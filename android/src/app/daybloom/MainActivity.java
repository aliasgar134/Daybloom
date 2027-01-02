package app.daybloom;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** A single trusted, bundled origin. The APK has no INTERNET permission. */
public final class MainActivity extends Activity {
    private static final String ORIGIN="https://appassets.androidplatform.net/";
    private static final int NOTIFICATIONS=101, EXPORT=102, IMPORT=103, HEALTH=104, PICK_DATA=105;
    private String importMime;
    private void pickImport(String mime){
        try{
            importMime=mime;
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType(mime),PICK_DATA);
        }catch(RuntimeException e){toast("No file picker available");}
    }
    private void deliverImport(Uri uri){
        if(uri==null){dispatch("importFile","{\"error\":\"cancelled\"}");return;}
        Uri source=uri;
        worker.execute(()->{
            try(InputStream input=getContentResolver().openInputStream(source)){
                if(input==null)throw new IOException();
                java.io.ByteArrayOutputStream buffer=new java.io.ByteArrayOutputStream();
                byte[] chunk=new byte[8192];
                int read,total=0;
                while((read=input.read(chunk))!=-1){
                    total+=read;
                    if(total>4_000_000)throw new IOException();
                    buffer.write(chunk,0,read);
                }
                String text=new String(buffer.toByteArray(),StandardCharsets.UTF_8);
                JSONObject payload=new JSONObject();
                payload.put("text",text);
                payload.put("name",source.getLastPathSegment()==null?"export":source.getLastPathSegment());
                dispatch("importFile",payload.toString());
            }catch(IOException|JSONException|RuntimeException failure){dispatch("importFile","{\"error\":\"unreadable\"}");}
        });
    }
    private String healthDay, healthTicket;
    private WebView web;
    private ActivityReader reader;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final AtomicBoolean running=new AtomicBoolean(false);
    private ValueCallback<Uri[]> selectedFile;
    private String exportContents;
    private String pendingUsage;
    private boolean ready;
    private final Uri appUri=Uri.parse("package:app.daybloom");

    @Override @SuppressLint("SetJavaScriptEnabled")
    public void onCreate(Bundle state){
        super.onCreate(state);
        reader=new ActivityReader(getApplicationContext());
        FrameLayout outer=new FrameLayout(this);
        outer.setBackgroundColor(0xfffffffC);
        web=new WebView(this);
        web.setBackgroundColor(0xfff8f9f5);
        outer.addView(web,new FrameLayout.LayoutParams(-1,-1));
        setContentView(outer);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            int light=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(light,light);
            outer.setOnApplyWindowInsetsListener((v,insets)->{
                Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime()|WindowInsets.Type.displayCutout());
                v.setPadding(i.left,i.top,i.right,i.bottom);
                return WindowInsets.CONSUMED;
            });
            outer.requestApplyInsets();
        }
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::back);

        WebSettings config=web.getSettings();
        config.setJavaScriptEnabled(true);
        config.setDomStorageEnabled(true);
        config.setAllowFileAccess(false);
        config.setAllowContentAccess(false);
        config.setBlockNetworkLoads(true);
        config.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        config.setJavaScriptCanOpenWindowsAutomatically(false);
        config.setSupportMultipleWindows(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request) {
                return !isHome(request.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                return loadAsset(request.getUrl());
            }
            @Override public void onPageFinished(WebView view,String url){
                if(view!=web||!isHome(Uri.parse(url)))return;
                ready=true;
                if(pendingUsage!=null){
                    dispatch("usage",pendingUsage);
                    pendingUsage=null;
                }
            }
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                // Android may reclaim the renderer while the user is in another app.
                // A dead WebView cannot be reused, even when its Activity is still alive.
                if(view!=web)return true;
                ready=false;
                web=null;
                outer.removeView(view);
                view.destroy();
                if(!isDestroyed()&&!isFinishing()){
                    new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Reopen Daybloom?")
                        .setMessage(detail.didCrash()
                            ? "Android System WebView stopped. If this happens again, update WebView or Chrome in the Play Store. Saved journal entries stay on this device."
                            : "Android closed this screen to free memory. Reopen your saved journal to continue.")
                        .setPositiveButton("Reopen",(dialog,which)->recreate())
                        .setNegativeButton("Close",(dialog,which)->finish())
                        .setCancelable(false)
                        .show();
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(selectedFile!=null)selectedFile.onReceiveValue(null);
                selectedFile=callback;
                try {
                    Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json");
                    for (String type : params.getAcceptTypes()) {
                        if ("text/csv".equalsIgnoreCase(type) || ".csv".equalsIgnoreCase(type)) {
                            picker.setType("text/*").putExtra(Intent.EXTRA_MIME_TYPES,
                                new String[]{"text/csv", "text/comma-separated-values", "text/plain"});
                        }
                    }
                    startActivityForResult(picker, IMPORT);
                }catch(RuntimeException e){
                    selectedFile=null;
                    callback.onReceiveValue(null);
                    toast("No file picker available");
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Device(),"Daybloom");
        web.loadUrl(ORIGIN+"index.html"+(getIntent().getBooleanExtra("showTasks",false)?"#tasks":getIntent().getBooleanExtra("showScreen",false)?"#screen":""));
    }
    private boolean isHome(Uri uri){
        return (ORIGIN+"index.html").equals(uri.buildUpon().fragment(null).build().toString());
    }
    private WebResourceResponse loadAsset(Uri uri){
        String path=uri.getPath();
        if(uri.toString().startsWith(ORIGIN)&&path!=null&&path.matches("/[a-zA-Z0-9_./-]+")&&!path.contains("..")){
            String type=null;
            if(path.equals("/index.html"))type="text/html";
            else if(path.endsWith(".js"))type="application/javascript";
            else if(path.endsWith(".css"))type="text/css";
            else if(path.endsWith(".txt"))type="text/plain";
            else if(path.endsWith(".png"))type="image/png";
            else if(path.endsWith(".svg"))type="image/svg+xml";
            else if(path.endsWith(".webp"))type="image/webp";
            else if(path.endsWith(".woff2"))type="font/woff2";
            else if(path.endsWith(".webmanifest"))type="application/manifest+json";
            if(type!=null){
                Map<String,String> headers=new HashMap<>();
                headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; manifest-src 'self'; base-uri 'none'; frame-src 'none'; form-action 'none'");
                headers.put("X-Content-Type-Options","nosniff");
                headers.put("Cache-Control","no-store");
                try{
                    return new WebResourceResponse(type,"UTF-8",200,"OK",headers,getAssets().open("www"+path));
                }catch(IOException ignored){ }
            }
        }
        return new WebResourceResponse("text/plain","UTF-8",404,"Missing",new HashMap<>(),new ByteArrayInputStream(new byte[0]));
    }
    private void back(){
        if(!ready){moveTaskToBack(true);return;}
        web.evaluateJavascript("Boolean(window.bloomBack && window.bloomBack())",r->{
            if(!"true".equals(r))moveTaskToBack(true);
        });
    }
    @Override public void onBackPressed(){back();}
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        if(ready&&intent.getBooleanExtra("showTasks",false))web.evaluateJavascript("location.hash='tasks'",null);
        if(ready&&intent.getBooleanExtra("showScreen",false))web.evaluateJavascript("location.hash='screen'",null);
    }
    @Override protected void onResume(){
        super.onResume();
        if(web!=null)web.onResume();
        dispatch("resume","true");
    }
    @Override protected void onPause(){
        dispatch("hidden","true");
        if(web!=null)web.onPause();
        super.onPause();
    }
    @Override public void onTrimMemory(int level){
        super.onTrimMemory(level);
        if(reader!=null)reader.trim(false);
    }
    @Override protected void onDestroy(){
        pendingUsage=null;
        if(reader!=null)reader.trim(true);
        ready=false;
        if(selectedFile!=null)selectedFile.onReceiveValue(null);
        selectedFile=null;
        exportContents=null;
        if(web!=null){
            web.removeJavascriptInterface("Daybloom");
            web.destroy();
            web=null;
        }
        worker.shutdown();
        super.onDestroy();
    }
    private void toast(String message){
        Toast.makeText(this,message,Toast.LENGTH_SHORT).show();
    }
    private void dispatch(String name,String validJson){
        runOnUiThread(()->{
            if(web==null||isDestroyed())return;
            if(!ready){
                if("usage".equals(name))pendingUsage=validJson;
                return;
            }
            // Quoted JSON keeps package labels entirely in data, never script.
            String current="usage".equals(name)&&!reader.allowed() ? "{\"error\":\"permission\"}" : validJson;
            String payload=JSONObject.quote(current).replace("\u2028","\\u2028").replace("\u2029","\\u2029");
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('bloom-"+name+"',{detail:JSON.parse("+payload+")}))",null);
        });
    }
    private void showSettings(){
        Intent usage=new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        try{startActivity(new Intent(usage).setData(appUri));}
        catch(RuntimeException unavailable){
            try{startActivity(usage);}
            catch(RuntimeException error){toast("Open Usage Access from Android Settings.");}
        }
    }
    private boolean healthAvailable(){
        return Build.VERSION.SDK_INT>=34 && HealthReader.available(this);
    }
    // Devices reviews are request-scoped. The existing single check-in flow
    // must never accept a response sent to a previous screen.
    private void deliverHealth(String day, String ticket, String result) {
        if (ticket == null) {
            dispatch("health", result);
            return;
        }
        try {
            JSONObject reply = new JSONObject(result).put("requestId", ticket);
            if (!reply.has("date")) reply.put("date", day);
            dispatch("healthReview", reply.toString());
        } catch (JSONException invalid) {
            dispatch("healthReview", "{\"error\":\"unavailable\"}");
        }
    }
    private void requestHealth(String date, String ticket) {
        if (date == null || !date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return;
        if (!healthAvailable() || healthDay != null) {
            deliverHealth(date, ticket, "{\"error\":\"unavailable\"}");
            return;
        }
        healthDay = date;
        healthTicket = ticket;
        try {
            if (HealthReader.hasAccess(this)) readHealth();
            else requestPermissions(HealthReader.permissions(), HEALTH);
        } catch (RuntimeException e) {
            healthDay = healthTicket = null;
            deliverHealth(date, ticket, "{\"error\":\"unavailable\"}");
        }
    }
    private void readHealth() {
        if (healthDay == null) return;
        String date = healthDay, ticket = healthTicket;
        healthDay = healthTicket = null;
        if (!healthAvailable()) {
            deliverHealth(date, ticket, "{\"error\":\"unavailable\"}");
            return;
        }
        HealthReader.read(getApplicationContext(), date, worker, result -> deliverHealth(date, ticket, result));
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==HEALTH)readHealth();
        if(code==NOTIFICATIONS){
            boolean ok=results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED;
            dispatch("permission",Boolean.toString(ok));
            if(!ok&&!shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))
                toast("Turn on Daybloom notifications in Android app settings.");
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(request==IMPORT&&selectedFile!=null){
            selectedFile.onReceiveValue(uri==null?null:new Uri[]{uri});
            selectedFile=null;
        }else if(request==PICK_DATA){
            deliverImport(uri);
        }else if(request==EXPORT){
            String contents=exportContents;
            exportContents=null;
            if(contents==null||uri==null)return;
            Uri target=uri;
            worker.execute(()->{
                try(OutputStream output=getContentResolver().openOutputStream(target,"wt")){
                    if(output==null)throw new IOException();
                    output.write(contents.getBytes(StandardCharsets.UTF_8));
                }catch(IOException|RuntimeException failure){dispatch("export","false");return;}
                dispatch("export","true");
            });
        }
    }
    public final class Device {
        @JavascriptInterface public boolean healthSupported(){return healthAvailable();}
        /** available / needs_update / update_required / unsupported_android_version / unavailable. */
        @JavascriptInterface public String healthCapability(){
            if(Build.VERSION.SDK_INT<34)return "unsupported_android_version";
            return HealthReader.capability(MainActivity.this);
        }
        /** Metrics the user has actually allowed, so the UI never claims more. */
        @JavascriptInterface public String healthPermissions(){
            if(!healthAvailable())return "[]";
            try{return new JSONArray(java.util.Arrays.asList(HealthReader.granted(MainActivity.this))).toString();}
            catch(LinkageError|RuntimeException e){return "[]";}
        }
        /** Hand the web app a user-picked CSV or JSON export without uploading it. */
        @JavascriptInterface public void importFile(String kind){
            runOnUiThread(()->pickImport(kind==null?"text/csv":kind));
        }
        @JavascriptInterface public void importHealth(String date){
            runOnUiThread(()->requestHealth(date, null));
        }
        @JavascriptInterface public void importHealthFor(String date, String requestId) {
            if (requestId == null || !requestId.matches("[a-zA-Z0-9_-]{8,80}")) return;
            runOnUiThread(() -> requestHealth(date, requestId));
        }
        @JavascriptInterface public void healthSettings(){
            runOnUiThread(()->{
                if(healthAvailable())HealthReader.manage(MainActivity.this);
            });
        }
        @JavascriptInterface public boolean access(){return reader.allowed();}
        @JavascriptInterface public void appTimer(String pkg){
            if(pkg==null||pkg.length()>450||!pkg.matches("[a-zA-Z0-9._]+"))return;
            runOnUiThread(()->{
                try{startActivity(new Intent(Settings.ACTION_APP_USAGE_SETTINGS).putExtra(Intent.EXTRA_PACKAGE_NAME,pkg));}
                catch(RuntimeException e){toast("Open Digital Wellbeing in Android Settings to set an app timer.");}
            });
        }
        @JavascriptInterface public void privateMode(boolean enabled){
            runOnUiThread(()->{
                if(enabled)getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
                else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            });
        }
        /** What this phone can enforce. Blocking is never claimed from here: the
         * job only reminds unless a block path exists, so the app shows a warning
         * instead of promising a block it cannot apply. */
        @JavascriptInterface public String limitSupport(){
            return "{\"block\":false,\"nudge\":false}";
        }
        @JavascriptInterface public void limitWatch(String raw){
            if(raw==null||raw.length()>120000)return;
            worker.execute(()->{
                try{AppLimitJob.configure(getApplicationContext(),raw);}
                catch(Exception error){runOnUiThread(()->toast("Android couldn’t update app limit reminders."));}
            });
        }
        @JavascriptInterface public void settings(){runOnUiThread(MainActivity.this::showSettings);}
        @JavascriptInterface public String icon(String pkg){return reader.icon(pkg);}
        @JavascriptInterface public void queryUsage(){
            if(!running.compareAndSet(false,true))return;
            worker.execute(()->{
                try{dispatch("usage",reader.summary().toString());}
                catch(SecurityException denied){dispatch("usage","{\"error\":\"permission\"}");}
                catch(Exception failure){dispatch("usage","{\"error\":\"unavailable\"}");}
                finally{running.set(false);}
            });
        }
        @JavascriptInterface public boolean notifications(){return ReminderReceiver.permitted(MainActivity.this);}
        @JavascriptInterface public void requestNotifications(){
            runOnUiThread(()->{
                if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFICATIONS);
                }else if(!notifications()){
                    try{startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));}
                    catch(RuntimeException e){toast("Open notification settings in Android.");}
                }else dispatch("permission","true");
            });
        }
        @JavascriptInterface public void schedule(String json){
            if(json==null||json.length()>100000)return;
            worker.execute(()->{
                try{ReminderReceiver.schedule(MainActivity.this,new JSONObject(json));}
                catch(Exception e){runOnUiThread(()->toast("Android couldn’t schedule reminders."));}
            });
        }
        @JavascriptInterface public void saveFile(String json){saveDocument(json,false);}
        @JavascriptInterface public void saveTally(String csv){saveDocument(csv,true);}
        private void saveDocument(String contents,boolean csv){
            if(contents==null||contents.length()>10000000){dispatch("export","false");return;}
            runOnUiThread(()->{
                exportContents=contents;
                try{
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(csv?"text/csv":"application/json")
                        .putExtra(Intent.EXTRA_TITLE,(csv?"Tally-":"Daybloom-")+LocalDate.now()+(csv?".csv":".json")),EXPORT);
                }catch(RuntimeException e){exportContents=null;dispatch("export","false");}
            });
        }
    }
}
