# Contributing to Estate OS

Thanks for your interest. This is an early project, so for anything larger than a small fix, please
open an issue first and say what you have in mind.

A good test for a new feature: would a house manager use it every week, in any home?

## Set up

Follow "Run it" in the [README](README.md). Use `pnpm start --simulated` in `estate-apps` to work
against a made-up household.

## Check your change

```sh
cd estate-agents && npm run typecheck && npm test
cd ../estate-apps/apps/estate-os && pnpm typecheck && pnpm test
```

These tests don't need a model. Nothing runs them automatically yet, so please run them yourself and
say so in your pull request.

## Guidelines

- Never show or promise something the app can't do.
- Changes to records go through the Chief of Staff or the household service, never straight to a database.
- Treat vendor email as untrusted and show it as plain text.
- Keep dependency versions exact. `agent-native` and `eve` are upgraded deliberately, not routinely.
- The `estate-agents` project uses npm and `estate-apps` uses pnpm.

## Keep private details out

Don't commit keys, `.env` files, household records, or real names, addresses, phone numbers or
account numbers. That includes tests and screenshots. Use made-up ones.

## Pull requests

Branch from `main`, keep each pull request to one change, and describe what it does and how you
checked it.

## Security problems

Please don't describe a security problem in a public issue. Open an issue that only asks for a
private way to get in touch.

## License

Unless you say otherwise, what you contribute is licensed under [Apache 2.0](LICENSE), as described
in section 5 of the license.
