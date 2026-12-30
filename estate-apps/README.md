# Estate OS

One app for the house manager, built on agent-native 0.248.0. It needs the `estate-agents` project beside this folder, Node 26 and the local model.

```bash
pnpm install
pnpm start --simulated
```

`pnpm start` uses the household's own records. `--simulated` uses the made-up Harbor House. `--home "Lake House"` uses an empty test home of that name; add `--time-zone America/Chicago` to choose its time zone. Either one starts the records, the agents and the app, and Ctrl+C stops all three. Then open http://127.0.0.1:8080/today.

- `apps/estate-os`: the app
- `scripts/start.mjs`: the start command. The app is blocked from connecting to anything beyond this Mac.

The agents run as a built program, rebuilt at each start, so conversations are still there after a restart. They are kept in `.eve/.workflow-data` in the estate-agents project, on this Mac. Updating eve to another version ends them.

Only the app can talk to the agents. It uses a key made fresh at each start.

The app runs in development mode. agent-native's built version won't start without a Postgres server.
