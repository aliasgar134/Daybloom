package app.daybloom;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;

/** Standalone rationale, available from Health Connect without opening a journal. */
public final class PrivacyActivity extends Activity {
    @Override public void onCreate(Bundle savedInstanceState){
        super.onCreate(savedInstanceState);
        new AlertDialog.Builder(this)
            .setTitle("Your health data in Daybloom")
            .setMessage("Health Connect is optional. When you tap Import on a check-in, Daybloom reads only the types you allow: steps, distance, active and total calories, sleep, hydration, heart rate, resting heart rate, heart-rate variability, blood oxygen and exercise. It reads the totals for the selected day. Sleep covers 6 pm the night before to noon. Daybloom never writes to Health Connect or requests background health access.\n\n"
                +"Review the numbers before saving. Your journal uses saved entries to show trends and adapt task suggestions to your energy and goals. These suggestions are for planning, not medical advice.\n\n"
                +"Records stay in this app on your device. Daybloom has no internet permission and does not sell data or show ads. A backup you choose to export includes your entries in a readable file. Keep it private.\n\n"
                +"Revoke access in Health Connect. To delete saved imports, open Health, edit the day and choose Clear day. Clear all data in Settings under Data & privacy to erase the journal. Delete any exported files separately.")
            .setPositiveButton("Done",(dialog,which)->finish())
            .setOnCancelListener(dialog->finish()).show();
    }
}
