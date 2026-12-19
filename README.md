# AgentRQ for Jira

A Jira Cloud app that sends an issue, with its comments, to a workspace of your [AgentRQ](https://agentrq.com) account, where an agent picks it up as a task.

On an issue, choose **••• → Send to AgentRQ**:

![An issue in Jira: open the ••• menu, then choose Send to AgentRQ](assets/send-to-agentrq.png)

1. The first time, choose **Connect AgentRQ** and allow the app on AgentRQ's consent page. Each Jira user connects their own AgentRQ account.
2. Pick a workspace, and whether the task is for the agent or for you, then choose **Send to AgentRQ**. Optionally, write **Instructions** that say what to do with the issue, as an AgentRQ trigger's do: `{{EVENT_PAYLOAD}}` in them is replaced by the issue, and without it the issue follows them. They are kept for your next send to that workspace, so they are written once; send them empty to forget them. They can be up to 10,000 characters.

   ![The Send to AgentRQ dialog: pick a workspace, choose who gets the task, then send it](assets/send-dialog.png)

3. The task's title is the issue's key and summary. Its body holds your instructions, if any, and the issue: a link back to Jira, every field of the issue you can see, custom fields included, its description, and every comment made so far. A field whose text spans several lines, such as a rich-text custom field, gets a section of its own after the description. A few fields that mean nothing to an agent stay out: the rank, the development summary, service-management SLAs, and bookkeeping such as votes, watchers and when you last viewed the issue. The images the issue and its comments show are copied into the task, up to 2.5 MiB per send; every other file, and an image that does not fit, is listed with a link to it in Jira.

Open the action again on that issue and it links to the task. From there, sending the comments made since is **optional**: nothing reaches AgentRQ until you press a button, so to send nothing, close the dialog with its **×**.

![The dialog for an issue already sent: open the task, optionally send the comments made since, or close it with × to send nothing](assets/sent-dialog.png)

- **Send new comments** posts each comment made since, oldest first, as a reply on the task, with the images it shows, so the agent reads it. A comment is sent once: an edit to it later is not sent again.
- **Send as a new task** forgets the task, so the issue can be sent again, to any workspace.

If the task was deleted in AgentRQ, **Send new comments** says so and offers to send the issue again.

The app reads the issue as the person who sends it, so it never sends a comment they cannot see. It talks to AgentRQ through the account-wide MCP server, with the same OAuth sign-in as any MCP client: it lists your workspaces, creates the task, and replies to it, and nothing else.

## Install it

A Jira site admin installs it from **[this installation link][install]**: sign in to Atlassian, pick the Jira site, and choose **Install**. The app asks to read Jira issues, to keep its own storage, and to talk to `mcp.agentrq.com`. Updates reach every site without another install; a new permission asks the admin again.

[install]: https://developer.atlassian.com/console/install/44adfa3d-8d08-49dd-9848-eac717d9e93c?signature=AYABeChMZguGfCa3QqR%2BL7KxslYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBYNjxjz%2BekxnkpX3xf2FmsQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDDNOPHyj4Ve6KCEKRAIBEIA7lFWUIcRl3KskQuA0E0LhO0zDTmyOIWFrfqkNBpSOrobNtEy0ClQdVdtWP4C5mk%2FoJ3BNyORHperRaeMAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGL5zfBJEasHA8ZDT4dMHfbAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMjTRINQzdNGEmXg0vAgEQgDv0sGsu1oTQN2cUCxKlqu7%2FZ7Ia%2FfyapMFNYyxfK8Pe1NCeZaacOK%2BlHoxXDHuKRz%2FDcDIZB%2BkkCWPmmgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaKHqTerC1qBxH6Q2MnAmsUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxbQ%2FD6bfbzUXfMU3gCARCAO4BJP29Z9TLeKVL3Luza0CWeYHN58%2FTe5dEGToSwFMuYVRJ%2FLBsNkwjGDFwC8wBTw1%2FnOzDhJR51%2FAa%2BAgAAAAAMAAAQAAAAAAAAAAAAAAAAAMIz2UkkGlZaUXeg5run6Yn%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLB2J0UzwRJ%2FbV97bZ6VMvc3IM3dxjjFkInqtySF9j0t4d1L9b8MJR1pQ9gaNuxnsCkND0WXJ7F6vt9YLxNRMRfd40%3D&product=jira

## Deploy it yourself

To build and deploy your own copy, for a server of your own or to change the app, you need Node.js 22 or later, the Forge CLI (`npm install -g @forge/cli`) and an Atlassian developer account (`forge login`).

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

`src/` holds the app: `index.js` wires Forge to `app.js`, the dialog's calls; `agentrq.js` is the MCP client, `jira.js` reads the issue, `task.js` writes the task, `fields.js` turns the issue's fields into text, `attachments.js` picks the files to copy, `instructions.js` holds the placeholder and length limit the dialog shares with it, and `adf.js` turns Jira's rich text into markdown. `src/frontend/` is the dialog (UI Kit).

## License

[AGPL-3.0](LICENSE).
