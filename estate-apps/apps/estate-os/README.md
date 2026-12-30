# Estate OS app

The house manager's screens: the Chief of Staff, the household calendar and the vendor inbox. See the README two folders up to run it.

- `app/components/chief`: the conversation, approvals and receipts. The agents run in the estate-agents project.
- `app/lib/dictation.ts`: the microphone button. It uses the browser's Web Speech API: on this device when the speech files are there, otherwise the browser's online service, after the person chooses it.
- `app/lib/conversations.ts`: the list of earlier conversations. This browser keeps an id, a date and the start of the first message for 30 days, separately for each home.
- Stop: the app stops the agents and also tells the household records, which then refuse anything a helper still tries to save for that reply. The receipt lists what was saved before the stop.
- `app/lib/hands-free.ts`: the spoken conversation. It uses only voices stored on this Mac, and approving is always a button press.
- `app/components/today`: the daily check-in, the first page.
- `app/components/calendar`, `app/components/inbox`: what the household service holds. Times are always on the household's clock. The manager can add, move and cancel visits on the calendar; the household service checks each one. Emails are sent from the inbox, only by the manager's press of "Approve and send".
- `app/components/binder`: the record books and the home warranty, with tabs, search and the add dialog (`Shell.tsx`). The intake templates come from the household service; the headings within a tab are in `app/lib/binder.ts`.
- `server/routes/api`: the only way out of the browser. The household keys stay here.
- `server/lib/manager.ts`: who is using the app. It refuses to work with sign-in on until accounts are linked to a household.
- `server/plugins/agent-chat.ts` and `terminal.ts` are empty on purpose, so agent-native's own agent and terminal don't start.
