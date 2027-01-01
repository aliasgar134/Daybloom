package app.daybloom;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Re-arms the app-limit check after Daybloom is updated. Android forgets
 * periodic jobs across an update, so without this limits would silently stop.
 * It deliberately does not listen for BOOT_COMPLETED: that would need an extra
 * RECEIVE_BOOT_COMPLETED permission, and after a reboot the check is re-armed
 * as soon as Daybloom is next opened (the web app re-sends the limits). It does
 * not read app history or hold any limit data of its own. */
public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent){
        if(context==null||intent==null) return;
        String action=intent.getAction();
        if(!Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) return;
        try{
            SharedPreferences saved=context.getSharedPreferences("limits",Context.MODE_PRIVATE);
            String active=saved.getString("active",null);
            if(active==null||active.isEmpty()) return;
            // A reboot ends any temporary release: the limit comes back as set.
            AppLimitJob.configure(context,active);
        }catch(Exception ignored){
            // Nothing to restore, or the scheduler is not available right now.
        }
    }
}
