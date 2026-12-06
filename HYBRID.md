# Ponytail Hybrid — integration preview

This fork keeps the upstream MIT-licensed Ponytail optimization engine and native band. The new Combo tab is a read-only view of an existing local OmniRoute gateway, with model selection delegated to Claude Code's native model command.

## Current behavior

- Combo tab in the compact and expanded band.
- Reads explicit model steps (including nested combos) from the local gateway.
- Shows cached provider quota percentages, observation age and reset countdown when the provider reports them. Does not invent exact remaining token counts.
- The original Ponytail session token counter remains available.
- Auto selects the configured Combo using Claude Code's model command. Manual selection of an individual model can bypass Combo failover; Auto returns to the Combo.
- Automatic routing and daemon startup settings default to on for sessions already connected to local OmniRoute. At session startup the plugin checks the gateway and requests its installed CLI's documented `serve --daemon --no-open --no-tray` mode if needed. OmniRoute handles fallback itself, not a second AI agent or terminal.
- Reads cached quotas on opening the tab, on Refresh, and at most once a minute after completed turns while the tab is open. Does not continuously poll paid providers or silently spend tokens.
- Does not rewrite CLAUDE.md, agents, rules, credentials, storage or Claude settings. Does not install dependencies, register login persistence or change provider authentication.

## Requirements and limits

This is a source preview, not a tested release. It requires a compatible Claude Code build with native band hooks, an installed and configured OmniRoute CLI (tested source contract: v3.8.54), a working local gateway on port 20128, and a Claude Code session already routed to that gateway. The fork cannot intercept or redirect an existing direct Anthropic connection using the band alone. Non-Claude providers and model identifiers may be rejected by Claude Code, and successful failover, tool compatibility and desktop support have not been verified. Auto routing must not be mistaken for automatic switching of whole coding apps.

In plugin settings, set **OmniRoute Combo** to the exact existing Combo name (default Auto-Coding). The management APIs may require a separate management-authorized key; supply it using the sensitive plugin setting, never a provider OAuth token or a key committed to Git. Keep the gateway local; do not disable its authentication. For Windows npm installs, the startup helper assumes the normal APPDATA npm global package path. Other installs may need the gateway started by the existing supported service.

The gateway owns provider selection and quota monitoring. For independent startup at Windows login, OmniRoute's own `omniroute autostart enable --no-tray` is available; this preview does not modify Windows startup settings. It cannot make Claude Code use a gateway that has not been configured.

Remaining quota is generally reported as a percentage of an account window rather than a number of tokens. Cached readings may lag behind actual usage. Multiple accounts and different reset windows are not additive. Wildcard Combo steps are not expanded in this preview. Unknown quota is shown as unknown.

## Review before installation

The branch has not been exercised on Windows 10 or with a live Claude desktop or CLI account. Review the native hook API types, test model command behavior and gateway authentication, and validate daemon startup and fallback before using it as a replacement for a working installation. Do not remove your original plugin or modify your existing settings until validation is complete.

Upstream: https://github.com/DietrichGebert/ponytail
Router: https://github.com/cheaper-inference/OmniRoute
