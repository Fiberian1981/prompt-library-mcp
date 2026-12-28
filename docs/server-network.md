# Server: access and networking examples

First startup: open the personal `/setup/#setup=…` link printed by the installer, choose username and password and select **Save and continue**. To change them later, select **Change credentials** on `/setup/` and authenticate with your current credentials. Saved prompts are preserved; reconnect providers after changing credentials. Keep the initial link private; it cannot replace an existing account.

The default bind is `0.0.0.0` (all IPv4 interfaces). Open the guide using a reachable server IP or hostname; `SERVER-IP` in installer output is a placeholder. Existing installations preserve their saved bind; use `--bind 0.0.0.0` to change it.

[Italiano](server-network.it.md)

The installer manages **one Prompt Library container**, its data volume, credentials and a published HTTP port. The following configurations are examples to adapt to your infrastructure. The installer does not apply DNS, certificates, proxies, NAT or network rules.

## Two separate addresses

- **HTTP backend:** where the container listens, for example `http://127.0.0.1:3001`. Selected with `--bind` and `--port`.
- **Client HTTPS URL:** the final address advertised by OAuth, selected with `--public-url`, for example `https://prompts.example.com`. Do not append `/mcp`: the app adds it.

You can install the container before knowing the final URL. In that case `https://localhost` is a placeholder and the guide says so. Before connecting clients, set the final HTTPS URL and make it reachable with a certificate trusted by clients. Backend HTTP is for your proxy and local checks; clients authenticate through OAuth after signing in with the owner username and password.

## Scenarios

Run these commands from the source or extracted ZIP directory. Addresses are examples.

| Scenario | Installer options | External configuration |
| --- | --- | --- |
| Docker machine only | `--bind 127.0.0.1 --port 3001` | HTTP health and guide available on that machine; server clients still require HTTPS |
| Proxy on the same machine | `--bind 127.0.0.1 --public-url https://prompts.example.com` | Proxy forwards to the local backend |
| Proxy on another LAN machine | `--bind 192.168.1.50 --public-url https://prompts.example.com` | Proxy must reach that IP and port |
| Clients accessible only through LAN/VPN | `--bind 192.168.1.50 --public-url https://192.168.1.50` | HTTPS certificate valid for the IP and trusted by the client, plus LAN/VPN access |
| Access through a public IP | `--bind 0.0.0.0 --public-url https://203.0.113.10` | HTTPS termination with a certificate valid for the IP, networking/firewall/NAT as appropriate |
| Domain with A/AAAA record | `--bind 127.0.0.1 --public-url https://prompts.example.com` | DNS points to the HTTPS entry point; same-machine proxy or LAN bind for a separate proxy |

`--bind` must be an IP **assigned to the Docker machine**, or `0.0.0.0` (IPv4 interfaces) or `::` (IPv6 according to Docker). Do not bind to the router's public IP if it does not belong to the server. With NAT, use the server's local IP. `--bind ::1` publishes on IPv6 loopback; the installer handles brackets in Docker mappings. A LAN or all-interface bind publishes the HTTP backend: choose who may reach it in your network.

**ChatGPT Web and Claude remote connectors** contact the server from their own infrastructure. A LAN IP, a VPN available only on your computer, or `localhost` is insufficient for these connections. Provide an HTTPS address reachable from that infrastructure or a connection mechanism supported by the client. See the [README](../README.md) for the local desktop route.

## Example 1: Caddy on the Docker machine

Prepare the application:

```bash
bash install-server.sh --bind 127.0.0.1 --public-url https://prompts.example.com --yes
```

Add this to your Caddyfile and reload Caddy according to your installation:

```caddy
prompts.example.com {
    reverse_proxy 127.0.0.1:3001
}
```

DNS must point to the HTTPS entry point. Manage the ports and requirements for certificate issuance yourself. Caddy is external to the Prompt Library Docker distribution.

## Example 2: Caddy on another host, including Proxmox

Example: application in LXC/VM `192.168.1.50`, Caddy on its host or another machine.

```bash
bash install-server.sh --bind 192.168.1.50 --public-url https://prompts.example.com --yes
```

On the existing Caddy:

```caddy
prompts.example.com {
    reverse_proxy 192.168.1.50:3001
}
```

DNS points to Caddy's entry point. The application container does not need ports 80/443. The proxy must reach server port 3001. If Docker runs inside LXC, prepare its Docker requirements according to your Proxmox configuration.

## Other solutions

You may use Nginx, Traefik, Nginx Proxy Manager, a load balancer or a tunnel providing the required HTTPS. Forward to the container's published IP/port and preserve paths, OAuth requests, the `Authorization` header and MCP streaming. Avoid additional authentication that prevents clients from reaching OAuth endpoints. The advertised URL must match the clients' URL.

For a subpath use `--public-url https://example.com/prompt-library`. The proxy must preserve `/prompt-library`; health, guide and MCP are `/prompt-library/health`, `/prompt-library/setup/` and `/prompt-library/mcp`. The container's internal health check also uses this prefix.

## Check the app and external access separately

On the Docker machine, for a deployment without a subpath on the default port:

```bash
curl --fail http://127.0.0.1:3001/health
curl -i http://127.0.0.1:3001/mcp
```

Health must return `status: ok`, `service: prompt-library`, `mode: server`; `/mcp` must reject requests without tokens with `401` and `WWW-Authenticate`. Adapt these addresses for a LAN bind, different port or subpath. The guide is at `/setup/` on the same backend and displays no credentials.

From a machine that needs to reach the final URL:

```bash
curl --fail https://prompts.example.com/health
curl -i https://prompts.example.com/mcp
```

Then open `https://prompts.example.com/setup/` and connect clients. Installer success verifies the container; these HTTPS checks and actual app tests verify external access and real connections.

For a loopback bind on a server accessed over SSH, you can read the guide in your computer's browser with a temporary forward:

```bash
ssh -L 3001:127.0.0.1:3001 USER@SERVER
```

Open `http://127.0.0.1:3001/setup/` on your computer. This forward helps you read the guide and does not make the server reachable by web connectors.

## Change address or port

Rerun from the downloaded directory, specifying the existing destination:

```bash
bash install-server.sh --install-dir ~/prompt-library-server \
  --bind 192.168.1.50 --port 3001 --public-url https://prompts.example.com --yes
```

The data volume, account and key are preserved. Changing the HTTPS URL changes the OAuth identity: reconnect and authorize clients again. Updates reuse saved settings when options are omitted. Older installations with included Caddy require a separate proxy migration; the new installer stops before changing them.

## Sources

Checked on 2026-10-03: [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/), [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy), [Caddy HTTPS](https://caddyserver.com/docs/automatic-https).
