# Estate agents

A Chief of Staff agent with four helpers, working on made-up household records. Everything runs on this computer.

## Run it

Needs Node 26 and Ollama with `qwen3.5:latest`.

```sh
npm install
npm run setup        # random local keys, and the local model's settings
npm run household    # terminal 1: records, rules, scheduled tickets
npm run agents       # terminal 2: chat with the Chief of Staff
npm run try -- "What is overdue?"      # or ask from a third terminal
npm test             # rules and household separation; needs no model
```

## Where things are

- `household/schema.ts`: the tables, in their own Postgres schema. `npx drizzle-kit generate` makes a migration after a change.
- `household/actions.ts`: every action, who may use it, and which ones ask a person first.
- `household/store.ts`: what each action does. It checks the household and the helper again.
- `household/binder.ts`: the binder: vehicles, appliances, systems, areas of the home, and the home warranty.
- `household/templates.ts`: what the binder asks for when each kind of thing is added, and its usual care.
- `household/today.ts`: the daily check-in.
- `household/intake.ts`: reads vendor email with a model that has no tools and no records.
- `agent/`: the Chief of Staff. `agent/subagents/` holds the helpers.

## Receipts

Every reply ends with a receipt that the system writes from the saved records, such as "Draft to Northside Heating. Waiting for your approval. Not sent." or "Nothing was saved or changed." The agent can't write or see it. If its words and the receipt disagree, trust the receipt.

For an app: eve's `result.reply` holds only the receipt. Use `readReply` in `agent/lib/receipt-text.ts` to get both parts.

## Waiting for helpers

While a helper is working, the Chief of Staff can't speak. The system says "Working on it…" once and waits, so the first real answer comes after every helper has reported back. If you write something new in the meantime, it answers that right away. The rule is in `agent/lib/waiting-text.ts`.

## Checking what replies claim

- **Codes never reach a helper.** The system removes access codes from every hand-off (`agent/lib/access-codes.ts`). For vendor messages it cuts the whole request to include one, because the helper often refused to write anything when it saw a code.
- **A claimed draft has to exist.** Before an answer is shown, the system compares what it says about drafts with the household records (`agent/lib/draft-claims.ts`). A false claim gets one retry; after that the false lines are replaced with "No draft was saved."
- **The same goes for "logged", "booked", "opened", "closed" and "updated"** (`agent/lib/saved-claims.ts`). The retry names the helper that should do the work, but never repeats a request a person may have declined. Answers to plain questions, such as "What is booked?", come from older records, so only claims about the agent's own work are checked there.

- **It never offers to send.** Agents can only save drafts; a person sends them from the Inbox. So replies that offer to send, ask for approval, or promise to do something later are trimmed (`agent/lib/cannot.ts`). The receipt shows the draft's wording. Loosen this when sending is built.

Restart `npm run household` after updating, or the check is skipped with a warning.

## Dates and times

Each household has its own time zone, stored as a place such as `America/New_York`. Visits are saved in UTC, but agents never see or send UTC: they use the date and time on the household's clock, and `household/time.ts` does all the converting. The approval question points out visits on a weekend or outside 9 AM to 5 PM; a person can still approve them. Add homes with `addHousehold`, which refuses a bad time zone. The service also checks saved homes when it starts.

Every agent is told today's date and what "next week" means (`agent/lib/today.ts`).

## Google Calendar

Optional. Ported from the `lgas-google-calendar` plugin. It works through a Google service account: a robot address that you share calendars with.

- **Busy times come in** every 5 minutes, for the next 180 days. Only start and end times are asked for, never event names. If Google can't be reached, the last known times stay and the approval question says so.
- **Booked visits go out** within a minute, and so do moves and cancellations, only if you name a visits calendar. The ticket title and times are sent, nothing else, and nobody is invited. They show as "free" in Google, so a visit never blocks itself. Changes made in Google are not read back. The simulated estate never sends anything.

To connect one:

1. In Google Cloud, make a project, enable the Google Calendar API, create a service account (it needs no roles), and create a JSON key for it. Save the key outside this project, readable only by you (`chmod 600`).
2. Add the settings to `.env.local`. A calendar's id is in Google Calendar under Settings > the calendar > Integrate calendar.

   ```
   GOOGLE_SERVICE_ACCOUNT_FILE=~/.config/estate-os/google-key.json
   GOOGLE_BUSY_CALENDARS=first-calendar-id,second-calendar-id
   ```

3. Run `npm run calendar:check`. It shows the address to share with.
4. In Google Calendar, share each calendar with that address, as "See only free/busy (hide details)". Run the check again.
5. Restart `npm run household`.

To also send booked visits, share a calendar with the same address as "Make changes to events", and add its id as `GOOGLE_VISITS_CALENDAR`. It can be a separate calendar or one of the busy ones.

## Binder

One record book for each vehicle, appliance, system and area of the home (yard, pest control, termites, whole-house water, roof). Each holds its details, routine care, maintenance log and warranties.

- **Routine care** is due by date. "Same date every year" suits spring and fall work: it keeps its date, whether the work is done early or late. A vehicle's care can also go by miles, whichever comes first.
- **A ticket opens** up to two weeks before the date, or 500 miles before the mileage. Logging the work closes the ticket and sets the next date.
- **Mileage** is the highest reading in the log. One that doesn't fit the others is refused.
- **Boats and mowers** are filed with the vehicles and count engine hours instead of miles. Their care opens a ticket 10 engine hours ahead. A boat keeps its hull ID, and a mower its serial number. An item with readings saved can't switch between miles and hours.
- **Water checks** keep pressure (psi) and dissolved solids (TDS, ppm). "High" means above 80 psi or 500 ppm. These are common guidelines, not limits set for one home.
- **The home warranty** has its own record: who to call, policy number, claim fee, what it covers, and when it ends. It shows on each item it covers.
- **Intake templates** (`household/templates.ts`) list the baseline details for each kind of thing, and its usual routines to tick. Blanks never block saving, and any other detail can be added to a record. To change what is asked, edit that file. A detail is kept by its name, so renaming one leaves the old name on records that already have it.
- **Each category** has its items, grouped under headings, their history together, and their warranties and papers. The headings are worked out from each item's template and name (`app/lib/binder.ts` in the app).
- **Search** matches category names and item names, makes and models. It does not search log entries.
- **Moving** an item to another category is for the manager, from its page. A vehicle stays a vehicle.
- **Removing** something sets it aside in the records. Nothing is erased.

Anyone in the home can log work, mileage and warranties. Only the manager can change a record, its routines or the home warranty, or remove something.

## Today

The daily check-in: visits in the next 7 days, the latest five vendor emails, routine care due in the next 30 days, other jobs due in the next 7, and warranties and renewals that end within 60 days or ended in the last 30. It is read straight from the records, with no model involved. An email that Google didn't confirm shows its address, never a vendor's name.

## Gmail

Optional. Vendor emails come in, and emails you approve go out. Use a mailbox made for the household, starting with a test one, never a personal inbox.

- **Coming in:** every minute, emails from the last 14 days, only from the addresses saved for your vendors. Nothing else in the mailbox is opened. An email counts as the vendor's only if Google confirmed the sender. Attachments are named, not opened.
- **Going out:** only when a manager presses "Approve and send" in the Inbox. It sends the exact words and address on the screen, once. Agents can't approve or send.
- **If Gmail doesn't answer** while sending, the email is never sent again by itself. The Inbox shows it until a copy turns up in Gmail's Sent folder or you check.
- **Permissions:** read and send. It can't change or delete anything in the mailbox.
- **Never in the simulated estate,** and never to made-up addresses such as `.test`.

To connect one:

1. Make the test Gmail account. While signed in to it, make a Google Cloud project and turn on the Gmail API.
2. Set up the sign-in screen with the "Personal" app type, if Google offers it. With "External, testing", add the account as a test user, and expect to sign in again every seven days.
3. Create a sign-in client of the type "Desktop app". Save its JSON file as `~/.config/estate-os/gmail-client.json`, readable only by you (`chmod 600`).
4. Add this to `.env.local`:

   ```
   GMAIL_CLIENT_FILE=~/.config/estate-os/gmail-client.json
   ```

5. Run `npm run mail:connect` and sign in. The sign-in is saved beside the client file. Then restart Estate OS.
6. In the Inbox, under "Vendor email addresses", give a vendor a real address you control, and send a test email from it.

`npm run mail:connect -- --disconnect` signs out and deletes the saved sign-in.

## Photos and files

Items, log entries, the home warranty and vendors can have photos (JPEG, PNG, WebP) and PDFs attached, up to 10 MB each. There is no **Add photo or file** button until you turn it on in `.env.local`.

**In a private Cloudflare R2 bucket.** Create a bucket with no public access, and an API token limited to reading and writing that one bucket. Then add:

```
R2_ACCOUNT_ID=
R2_BUCKET=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
# The one named home that uses the bucket, spelled as you give it to --home. Your own records use it without this.
R2_HOME=Lake House
```

Restart to apply. Only that home (and your own records) can reach the bucket.

**In a folder on this Mac**, for trying it out: `FILES_ON_THIS_MAC=1`. Files go in `data/files/<home>`. It applies to every home that doesn't use the bucket.

- Stored names are random. Location and camera details are removed from photos before they are stored; a PDF is kept exactly as it is.
- Removing a file in the app deletes it from where it is kept.
- Cloudflare encrypts what it stores but holds the keys, so this is not end-to-end encryption.
- The record backups hold the list of files, not the files.
- The agents can see a file's name, not what is in it.

## Backups

The household service saves a copy of its records each time it starts, and every 30 minutes while it runs. It keeps the newest 12, plus the last one from each of the latest 14 days, in `data/backups`. A copy only counts once it has been opened and read.

To see them, or put one back (stop the service first):

```
npm run household:restore
npm run household:restore -- 1
```

Add `--simulated` after the `--` for the simulated estate. The records being replaced are moved aside, not deleted. The copies hold everything the records do, and they are on this computer only, so they don't help if the disk is lost.

## Test homes

For a blank home to try things in, give it a name:

```
npm run household -- --home "Lake House" --time-zone America/Chicago
```

The first start makes it, with you as its manager and nothing else: no assets, vendors or tickets. Without `--time-zone` it gets this computer's, and the zone can't be changed afterwards. Each test home has its own folder in `data/homes`; delete that folder to start fresh. Test homes never connect to your Google calendar or Gmail.

In place of `npm run household`, this runs the records only. To start everything on a test home, see the app's README. To put back one of its copies, add `--home "Lake House"` after the `--`.

## The simulated estate

"Harbor House" is a larger made-up home for testing: 40 assets, 12 vendors, 16 schedules, 15 renewals, 58 open tickets (the service opens 2 more that are due) and two years of history. It has look-alikes, a busy calendar and a sold car, and the answers are known. Dates move with today. See `household/simulate.ts`.

- `npm test` checks the rules against it, including a simulated year of upkeep. No model needed.
- `npm run compare -- local estate` asks the agents 12 questions about it and grades the saved records.
- `npm run household:simulated` lets you chat with it, in place of `npm run household`. It has its own saved folder, `data/simulated`; delete that folder to start fresh.

## Choosing the model

The local model is used until you set `ANTHROPIC_API_KEY` in `.env.local`, which git ignores. After that, Claude is the default.

`AGENT_MODEL=claude` or `AGENT_MODEL=local` picks the model for one run. `CLAUDE_MODEL` changes which Claude model it uses. Email reading always uses the local model.

There is no sign-in on this computer: every request runs as the made-up `local-dev` manager.

To compare models on the same eight requests, each in a fresh made-up household:

```sh
npm run compare -- local
npm run compare -- claude
```

## Moving to Supabase

The tables and migrations are plain Postgres. Replace the PGlite connection in `household/db.ts` with a Postgres one. Row-level security is not set up yet.
