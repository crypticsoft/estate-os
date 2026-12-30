# Estate OS

A private chief of staff for your house manager: a household binder, calendar, vendor inbox and
an agent with helpers, running on your own computer with a local model.

It is an early project built for local use. It has no user accounts, so don't expose it to a network.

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
