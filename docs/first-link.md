# Your first link

Everything on this page happens on your admin address, such as `admin.example.com`. If you do not have one yet, start with the [setup](setup.md).

## Create it

1. Choose **New link**.
2. Under **Where should it lead?**, paste the long address.
3. Under **Name**, type what comes after your domain, such as `arch`. Leave it empty for a random name.
4. Under **Note**, write what the link is for, if you like. Visitors never see it.
5. Choose **Create link**.

The page of the new link opens. **Copy** gives you the short address, and **Open** tries it.

```
https://go.example.com/arch?tag=youtube
        └─────┬──────┘ └┬─┘ └────┬────┘
         your domain   name    source
```

The source is [optional](#learn-where-clicks-come-from). A name has the letters a to z, digits and `-`, and `/` for folders, such as `docs/setup`. Visitors can type capital letters too.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="links-dark.png">
  <img src="links-light.png" alt="The list of links, with their collections, notes and clicks of the last 7 days">
</picture>

## See the first click

Open the short address, then load the link's page again. It shows clicks per day, countries and kinds of device. With the level **Full** under **Settings**, it also shows the time of day, systems, browsers and referring sites. [Privacy](privacy.md) says what that stores.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="details-dark.png">
  <img src="details-light.png" alt="Clicks by time of day, system, browser and referring site">
</picture>

- **A click is one visit.** The same person twice counts twice.
- **Bots and link previews are not clicks.** They are listed below the numbers as "Not included".
- Days follow the time zone under **Settings**, which is UTC until you change it.

## Learn where clicks come from

1. Open **Sources** and add a place where you share links, such as `youtube`.
2. Go back to the link. It now has one address for each source, such as `go.example.com/arch?tag=youtube`.
3. Use that address there and nowhere else.

Tags that are not on your list are counted together as "Unknown tag", so strangers cannot invent a source.

## Print it

Under **Share**, download the QR code as **SVG for print**, or as **PNG** for screens. The page says how wide it must be at least. **Scan a test print before you print many.**

The code contains a slightly different address, `go.example.com/q/arch`, so its visits are counted separately.

**Change how all codes look** opens a page where you choose two colors and an image for the middle, such as your logo. They apply to the codes of all links, and codes you already printed keep working. Colors that are too similar are refused, because phones could not read them. Any image is accepted, but one that looks like a QR code can confuse phones. Scan a code with your phone before you print many. Every link still offers its plain black code.

## Change it later

| You want to | Do this | What visitors notice |
|---|---|---|
| lead somewhere else | Change **Leads to** and save | The next visit goes to the new address |
| use a better name | Change **Name** and save | Both names work, also on printed codes |
| turn it off | **Delete** | "This link does not exist". **Bring back** undoes it |
| stop a dangerous link | **Block as dangerous** | "This link was blocked". **Unblock** undoes it |
| keep links together | Type a name under **Collection** and save it | Nothing |

A deleted or blocked link keeps its names, so no other link can take over a printed address. **History**, at the end of the page, shows the last 100 changes with who made them. Collections are not part of it.
