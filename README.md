# AgentRQ for Jira

A Jira Cloud app that sends an issue, with its comments, to a workspace of your [AgentRQ](https://agentrq.com) account, where an agent picks it up as a task.

On an issue, choose **••• → Send to AgentRQ**:

1. The first time, choose **Connect AgentRQ** and allow the app on AgentRQ's consent page. Each Jira user connects their own AgentRQ account.
2. Pick a workspace, and whether the task is for the agent or for you, then choose **Send to AgentRQ**.
3. The task's title is the issue's key and summary. Its body holds the issue's details, its description, a link back to Jira, and every comment made so far.

Open the action again on that issue and it links to the task. From there:

- **Send new comments** posts each comment made since, oldest first, as a reply on the task, so the agent reads it. A comment is sent once: an edit to it later is not sent again.
- **Send as a new task** forgets the task, so the issue can be sent again, to any workspace.

If the task was deleted in AgentRQ, **Send new comments** says so and offers to send the issue again.

The app reads the issue as the person who sends it, so it never sends a comment they cannot see. It talks to AgentRQ through the account-wide MCP server, with the same OAuth sign-in as any MCP client: it lists your workspaces, creates the task, and replies to it, and nothing else.

## Install it

You need Node.js 22 or later, the Forge CLI (`npm install -g @forge/cli`) and an Atlassian developer account (`forge login`).

```sh
npm ci
forge register            # gives the app its own id in manifest.yml
forge deploy
forge providers configure agentrq   # asks for a client secret: AgentRQ uses none, so enter any value
forge install             # pick Jira and your site
```

For production, add `-e production` to `deploy`, `providers configure` and `install`.

The app's icon is `assets/icon.png`: upload it in the [developer console](https://developer.atlassian.com/console/myapps/), on the app's page, since Forge sets an icon nowhere else.

`manifest.yml` is set up for agentrq.com. To use your own AgentRQ server, see below.

## Your own AgentRQ server

Forge fixes the address the app signs in to when it is deployed, so a server of your own needs its own deployment of this app. Run:

```sh
npm run configure -- https://mcp.your-domain.com https://your-domain.com
```

The first address is your server's MCP endpoint (`https://your-domain.com` if it has no `mcp.` host). The second, where links to tasks open, defaults to the first. The script reads the server's OAuth metadata, registers the app as an OAuth client there, and prints what to run: a `forge variables set AGENTRQ_APP_URL …` for the links, and the variables `manifest.yml` reads at deploy time (`AGENTRQ_MCP_ORIGIN`, `AGENTRQ_AUTHORIZE_PATH`, `AGENTRQ_TOKEN_PATH`, `AGENTRQ_CLIENT_ID`). Export them, then `forge deploy`.

The server must be reachable from the internet over `https://`, since Atlassian's servers make the calls.

## Development

```sh
npm ci
npm test    # unit tests, with 100% coverage required
npm run copyright   # every tracked source file carries the notice; `-- --fix` adds it
```

Pull requests also run the agentrq repository's other checks: a licence review of changed dependencies, and CodeQL.

`src/` holds the app: `index.js` wires Forge to `app.js`, the dialog's calls; `agentrq.js` is the MCP client, `jira.js` reads the issue, `task.js` writes the task, and `adf.js` turns Jira's rich text into markdown. `src/frontend/` is the dialog (UI Kit).

## License

[AGPL-3.0](LICENSE).
