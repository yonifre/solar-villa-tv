// Your settings. `npm run setup` copies this file to villa.config.js (which git ignores).
// Edit villa.config.js, then run `npm run deploy`.

export default {
  timeZone: "Asia/Bangkok",     // IANA name, e.g. "Europe/Athens", "America/Costa_Rica"
  place: "Your Island",         // bottom-left corner of the screen
  batteryKwh: 20,               // usable size of the whole battery bank, in kWh
  acTemp: 25,                   // the air-conditioning temperature you recommend, in °C
  usingLabel: "Villa using",    // e.g. "Both villas using" if two homes share one system
  sunline: "Our villa is powered only by the sun.\nPlease use electricity with care.",

  // Battery level (roughly, in %) where each state begins. Below `goEasy` the screen says "Save power".
  levels: { plenty: 60, good: 45, goEasy: 30 },

  // One entry per TV / villa. Each one gets its own private link.
  // The id ("main") must be letters and digits only, and matches the secret TV_KEY_MAIN.
  villas: {
    main: {
      name: "Villa Sol",
      wifi: { ssid: "Villa Sol", password: "change-me" },   // null hides the card
      checkoutTime: "11:00",                                  // null hides the time
      rules: [],   // ["Please take off your shoes inside.", ...]          empty hides the button
      tips: [],    // [{ title: "Sunset beach", text: "10 minutes by car" }] empty hides the button

      // OPTIONAL: a fixed greeting, for a home without guests.
      // greeting: { title: "Welcome home", wish: "Home sweet home." },

      // OPTIONAL: greet guests by name. A web address that returns your bookings as JSON.
      // See "Guest names" in the README. Leave null and the screen simply says "Welcome".
      guestApi: null,
      guestFrom: 12,    // hour on the check-in day from which the new guest's name is shown
      guestUntil: 12,   // hour on the check-out day until which it is shown
    },
  },

  // OPTIONAL: change or translate the messages. Anything you leave out keeps its default (src/texts.js).
  texts: {},
};
