<p align="center">
  <img src="docs/images/logo.png" alt="Estate OS logo" width="180">
</p>

<h1 align="center">Estate OS</h1>

<p align="center">A private chief of staff for your house manager.</p>

A household binder, calendar, vendor inbox and an agent with helpers, running on your own computer
with a local model. It is an early project built for local use. It has no user accounts, so don't
expose it to a network.

![The Today page](docs/images/today.png)

## Features

**Today**
- A daily check-in: visits, overdue jobs, what's waiting for you, and what's ending soon.
- Vendor services and routine care that are late or coming up.

**Binder**
- Records for vehicles, appliances, home systems, house and yard, and other things.
- Intake templates that suggest routine care, with a maintenance log for each item.
- Item warranties and a home warranty plan.
- Vendors with their contacts and regular services.
- Vehicle pages with mileage, registration and your own pictures.
- Tabs and search across items and categories.

**Chief of Staff**
- Ask about the house or say what you need. Helpers handle messages, scheduling, tickets and assets.
- Each reply that touches records has a receipt written from what was actually saved.
- Some changes ask for your approval first.
- Microphone and hands-free conversation in browsers that support them.

**Calendar and inbox**
- Add, move and cancel visits on the household's own clock.
- Draft messages to vendors. An email goes out only when you press **Approve and send**.
- Google Calendar and Gmail are optional. See `estate-agents/README.md`.

**Setup**
- A guided, do-it-in-any-order setup with a progress bar.
- A checklist for new homes in `estate-agents/NEW-HOME.md`.

Estate OS doesn't pay bills.

## Screenshots

### Binder
![The binder overview](docs/images/binder.png)

### Vehicle
![A vehicle page](docs/images/vehicle.png)

The vehicle photo isn't included. Put your own in `estate-apps/apps/estate-os/public/local/vehicles/`,
named after the item, such as `my-car.jpg`.

## What's here

- `estate-agents/`: the household records and the agents, built on eve.
- `estate-apps/`: the screens, built on agent-native.

The app needs both folders, side by side.

## Run it

You need Node 26.15.1, pnpm 10.29.1, and [Ollama](https://ollama.com) with `qwen3.5:latest`.

```sh
cd estate-agents && npm ci && npm run setup
cd ../estate-apps && pnpm install && pnpm start --simulated
```

Then open http://127.0.0.1:8080/today. `--simulated` uses a made-up household.
To try an empty home of your own, see `estate-agents/NEW-HOME.md`.

## License

Apache 2.0. See `LICENSE`. Code from other projects is credited in `THIRD_PARTY_NOTICES.md`.
