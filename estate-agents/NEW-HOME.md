# Setting up a new home

Work down the list. Each step says what to do and what you should see. Nothing here blocks: skip what the home doesn't have.

## Know before you start

These can't be done yet. Don't go looking for them.

- **Removing a vendor**, or saving a second contact for one.
- **Adding labels.**
- **Naming your own records or setting their time zone.** They start as "Demo home", on New York time, with sample vendors and assets.
- **Google Calendar or Gmail on a named home.** Only your own records connect.

So for now a named home is for trying Estate OS out, not for running a real house.

## 1. Start the home

Use Node 26 in every terminal: `nvm use 26.15.1`.

- [ ] In `estate-agents`, once per computer: `npm install`, then `npm run setup`.
  - **Check:** it ends with "Local model ready: estate-local". Ollama must be running.
- [ ] Check the software: `npm test`.
  - **Check:** the summary shows `fail 0`.
- [ ] In `estate-apps`: `pnpm start --home "Lake House" --time-zone America/Chicago`.
  - **Check:** the terminal says it made the test home, with your time zone, then "is ready".
- [ ] Open http://127.0.0.1:8080/today.
  - **Check:** today's date is right for the home, the home's name shows, and all four counts are 0.

The time zone can't be changed later. If it's wrong, stop Estate OS, delete `estate-agents/data/homes/<name>` and start again.

## 2. Add vendors

Do this first, so binder items can name their usual company.

- [ ] In **Binder**, under Vendors, press **Add vendor** for each company: name, what they do, and who to ask for, their phone and email if you have them. Put an address, hours or an account number under Notes.
  - **Check:** each shows in the list, and in the company picker when you add an item.

## 3. Fill the binder

In **Binder**, press **Add item** for each. Pick the kind first, and tick the usual care you want.

- [ ] Vehicles, boats and mowers, with today's mileage or engine hours.
- [ ] Large appliances. On the Appliances tab, **Add several at once** takes them in one go.
- [ ] Heating and cooling, water heater, water treatment, pool.
- [ ] Areas: yard and trees, pest control, termites, roof, whole-house water.
  - **Check:** each item shows under its category, and its care is listed on its page with a next date.
- [ ] Home warranty, if there is one: contact, policy number, claim fee, cover and end date.
  - **Check:** it shows on the items it covers.
- [ ] Item warranties, from each item's page.
  - **Check:** one ending within 60 days appears on Today under **Ending soon**.
- [ ] Log one past service on any item.
  - **Check:** it shows in that item's maintenance log.

## 4. Book the first visit

- [ ] In **Calendar**, press **Add visit** and book something next week.
  - **Check:** it shows on the calendar at the time you chose, and on Today under the next 7 days.

## 5. Test the Chief of Staff

Ask these in **Chief of Staff**. The receipt under each reply is written from the saved records: trust it over the wording.

- [ ] "What do we have?"
  - **Check:** it lists the items you added, and the receipt says nothing was saved.
- [ ] "What's coming up in the next 30 days?"
  - **Check:** the dates match Today and the binder.
- [ ] "Open a ticket to clean the gutters."
  - **Check:** the receipt names the new ticket. It's kept after you reload.
- [ ] "Ask <vendor> if they can come next week."
  - **Check:** the receipt says a draft was saved, not sent, and it's waiting in the Inbox.
- [ ] "Add our homeowners insurance, expiring June 1." Approve it if asked.
  - **Check:** the receipt names the renewal and the right year.

## 6. Check that it keeps

- [ ] Stop with Ctrl+C, then start again with the same `--home` name.
  - **Check:** the terminal says it opened the home, and everything you added is there.
- [ ] Stop again. In `estate-agents`: `npm run household:restore -- --home "Lake House"`.
  - **Check:** the newest copy counts your assets and history entries.

## Your own records only

- [ ] Google Calendar: see "Google Calendar" in `README.md`. **Check:** `npm run calendar:check` passes.
- [ ] Gmail, with a test mailbox first: see "Gmail" in `README.md`. **Check:** an email from a vendor's saved address shows in the Inbox.
