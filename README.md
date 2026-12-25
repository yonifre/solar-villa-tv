# Solar Villa TV

A calm welcome screen for the TV in a solar-powered home or holiday villa. It greets your guests, shows the Wi-Fi, and tells them in plain words how much battery is left and what helps, using live data from your **Deye** inverter.

![Morning, plenty of power](docs/screenshots/plenty.jpg)

It works on any TV that can open a web page, and there is a small app for Android TV / Google TV.

| | |
|---|---|
| ![Good](docs/screenshots/good.jpg) **Good**: a gentle tip | ![Go easy](docs/screenshots/goeasy.jpg) **Go easy**: what uses the most, and what to do |
| ![Save power](docs/screenshots/save.jpg) **Save power**: a clear, kind request | ![Evening](docs/screenshots/evening.jpg) **Evening**, with a check-out reminder |

The **Energy** button opens the details:

![Energy details](docs/screenshots/energy.jpg)

## What you get

- Battery level with four simple states: Plenty, Good, Go easy, Save power
- Advice that looks ahead: it considers the battery, the sun, the last three days, and whether tonight's pace will last until morning
- Your villa's name, Wi-Fi card, check-out reminder, and optional house rules and local tips
- Optional: greet guests by name from your booking system
- Optional: one alert a night on your phone if the battery may not last until morning
- Day and night colours that follow the local time
- **Read-only:** it never changes anything on your inverter

## Try it first, without any account

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/yonifre/solar-villa-tv.git
cd solar-villa-tv
npm install
npm run demo
```

Open <http://localhost:8787/tv>. Add `?level=orange&hour=20&guest=Emma` to the address to see other states.

## Install

We recommend running it on a **Cloudflare Worker**. It collects data day and night without a computer at home, every TV can reach it from anywhere, and it is designed to fit Cloudflare's free plan. You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up).

### 1. Get your Deye API keys

1. Your inverter must already appear in the **Deye Cloud** app.
2. Sign in at [developer.deyecloud.com](https://developer.deyecloud.com) with the same account and create an application.
3. Keep the **AppId** and **AppSecret**. You will also need your Deye Cloud email and password.

### 2. Describe your villa

```bash
npm run setup
```

This creates `villa.config.js`. Open it and fill in your details:

| Setting | What it is |
|---|---|
| `timeZone` | For example `Asia/Bangkok` |
| `place` | The text in the bottom-left corner |
| `batteryKwh` | Usable size of the **whole** battery bank, in kWh. The forecast depends on it |
| `acTemp` | The air-conditioning temperature you recommend |
| `sunline` | The sentence above the battery. Change it if you are also connected to the grid |
| `levels` | Where each state begins, in battery % |
| `villas` | One entry per TV or villa: `name`, `wifi`, `checkoutTime`, `rules`, `tips` |
| `villas.*.greeting` | Optional fixed greeting, for your own home |
| `villas.*.guestApi` | Optional, see [Guest names](#guest-names-optional) |
| `texts` | Optional: reword or translate the messages in `src/texts.js` |

Git ignores this file, so your Wi-Fi password is not uploaded if you fork the project.

If your Deye account is in the Americas, change `DEYE_BASE_URL` in `wrangler.jsonc` to `https://us1-developer.deyecloud.com`. If it has several stations, set `DEYE_STATION_ID` too.

### 3. Put it on Cloudflare

```bash
npx wrangler login
npx wrangler d1 create solar-villa-tv
```

Copy the `database_id` it prints into `wrangler.jsonc`, in place of `PASTE-YOUR-DATABASE-ID`. If it offers to edit the file for you, answer no. Then:

```bash
npm run deploy
```

Note the address it prints, such as `https://solar-villa-tv.your-name.workers.dev`. Now store your Deye details. Each command asks for the value and keeps it encrypted in Cloudflare:

```bash
npx wrangler secret put DEYE_APP_ID
npx wrangler secret put DEYE_APP_SECRET
npx wrangler secret put DEYE_EMAIL
npx wrangler secret put DEYE_PASSWORD
```

### 4. Create your private links

```bash
npm run links -- https://solar-villa-tv.your-name.workers.dev
```

This writes `private-links.txt`, with one link per TV and one admin link for checking the connection. **Keep them private:** whoever has a TV link can see that screen, including the Wi-Fi password.

Wait two minutes and open the TV link in your browser.

After any later change to `villa.config.js`, run `npm run deploy` again and reopen the page on the TV.

### 5. Show it on the TV

**Any TV with a browser:** open your private TV link.

**Android TV / Google TV:**

1. Download `solar-villa-tv.apk` from the [latest release](https://github.com/yonifre/solar-villa-tv/releases/latest).
2. On the TV, turn on **Developer options** (Settings → System → About, press *Android TV OS build* seven times), then **Wireless debugging** or **USB debugging**.
3. From a computer with [adb](https://developer.android.com/tools/adb), connected to the TV:

```bash
adb install solar-villa-tv.apk
```

4. Open the app with your link, so you don't have to type it with the remote:

```bash
adb shell "am start -n io.github.solarvillatv/.MainActivity -e url 'YOUR-PRIVATE-TV-LINK'"
```

You can also open the app and paste the link using the Google TV app on your phone as a keyboard. To change the link later, clear the app's data in the TV settings. When you are done, turn debugging off, especially on a TV that guests use.

<details>
<summary>Use it as the screensaver too (optional)</summary>

```bash
adb shell settings put secure screensaver_components io.github.solarvillatv/.EnergyDream
```

The screensaver can also switch the screen off after a while: about 10 minutes without sound, or 110 minutes with music playing. That needs one more permission, which only allows locking the screen:

```bash
adb shell dpm set-active-admin io.github.solarvillatv/.Admin
```

To uninstall the app later, first remove that permission in the TV's settings, under device admin apps.
</details>

<details>
<summary>Build the app yourself</summary>

With the Android SDK and Java 17: `cd android-tv && ./gradlew assembleRelease`. The file is in `app/build/outputs/apk/release/`.
</details>

## Guest names (optional)

Without this, the screen simply says "Welcome". To greet guests by name, set `guestApi` for a villa to an `https` address that returns your bookings as JSON:

```json
{
  "bookings": [
    { "name": "Emma", "check_in": "2027-05-01", "check_out": "2027-05-04" },
    { "name": "Liam", "check_in": "2027-05-04", "check_out": "2027-05-08" }
  ]
}
```

The right guest is chosen by date. The new name appears from 12:00 on the check-in day and the old one leaves at 12:00 on the check-out day; change this with `guestFrom` and `guestUntil`.

If your system already knows who is staying, it can answer with one guest, or `null` when the villa is empty:

```json
{ "guest": { "name": "Emma", "check_out": "2027-05-04" } }
```

- A booking may also have its own `greeting` ("Happy birthday, Emma") and `wish`.
- If the address needs a key, run `npx wrangler secret put GUEST_API_KEY`. It is sent as `Authorization: Bearer <key>`, to every `guestApi` you set.
- Answers are kept for 5 minutes. If the booking system is down, the last answer is used for up to 6 hours.
- Airbnb's calendar export (iCal) does not include guest names, so it can't be used for this directly.
- Send first names only, and never leave a guest list at a public address.

## Phone alert (optional)

Between 20:00 and 02:00, if the last hour's pace would leave less than 15% at 08:00, you get one notification that night. It uses the free [ntfy](https://ntfy.sh) app: subscribe there to a long, random topic name, then:

```bash
npx wrangler secret put ALERT_NTFY_URL
```

and enter `https://ntfy.sh/your-long-random-topic`. Anyone who knows the topic name can read it.

## If something is wrong

Open the admin link in `private-links.txt`. `last_error` says what happened.

| You see | Try |
|---|---|
| `Deye login failed` | Check the four Deye secrets and the region in `DEYE_BASE_URL` |
| `no station in this Deye account` | Use the account that owns the station in the Deye Cloud app |
| "This screen needs its private link" | Open the full link, including `?k=...` |
| "Energy data is updating" | The Deye logger has been offline for over an hour. Check its Wi-Fi |
| A level that feels too strict or too relaxed | Check `batteryKwh`, then adjust `levels` |

## Good to know

- The forecast is an estimate. Don't rely on it for critical equipment.
- It was built for off-grid homes with batteries.
- This is an independent project, not affiliated with Deye, Cloudflare, Airbnb or Google.

## License

[MIT](LICENSE)
