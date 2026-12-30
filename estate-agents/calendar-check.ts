// Checks the Google calendar settings: npm run calendar:check. It changes nothing, and shows only counts.
import { calendarSettings, google, readKey } from "./household/google.ts";

try {
  const settings = calendarSettings();
  if (!settings) console.log('No calendar is connected. See "Google Calendar" in the README.');
  else {
    const account = readKey(settings.keyFile);
    console.log(`Share each calendar with: ${account.email}`);
    const client = google(account);
    for (const [i, id] of settings.busy.entries()) {
      const busy = await client.busyTimes([id], new Date(), new Date(Date.now() + 30 * 86_400_000));
      console.log(`Calendar ${i + 1}: connected, ${busy.length} busy time(s) in the next 30 days`);
    }
    console.log(settings.visits ? "Booked visits WILL be sent to the visits calendar." : "Booked visits are not sent to Google.");
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
