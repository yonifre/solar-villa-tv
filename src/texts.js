// Messages for each energy level. Override any of them with `texts` in villa.config.js,
// for example: texts: { red: { title: "Save power", advice: "..." } }
export function buildTexts(cfg) {
  const t = `${cfg.acTemp ?? 25}°`;
  const base = {
    green: {
      title: "Plenty",
      morning: "The batteries are full of sunshine. Enjoy the morning: bake, cool the rooms, make yourself at home.",
      advice: "The batteries are full of sunshine. Enjoy the afternoon: bake, cool the rooms, make yourself at home.",
      evening: `We have enough power for tonight. Setting the air-conditioning to ${t} keeps the rooms comfortable and the batteries happy.`,
      note: `There is plenty of power stored, so please enjoy it. Air-conditioning at ${t} helps it last through the night.`,
    },
    yellow: {
      title: "Good",
      advice: `All good. A small thing that helps a lot: air-conditioning at ${t}, and off in empty rooms.`,
      note: `The batteries are in good shape. To keep it that way, please set the air-conditioning to ${t} and switch it off in empty rooms.`,
    },
    orange: {
      title: "Go easy",
      advice: `The air-conditioning uses most of our power. Please set it to ${t} and switch it off in empty rooms. Thank you, it makes a real difference.`,
      note: `The batteries are getting lower. The air-conditioning uses the most, so please set it to ${t}, switch it off in empty rooms, and leave the oven for sunny hours. Every bit helps.`,
    },
    red: {
      title: "Save power",
      advice: `Our batteries are running low. Please keep the air-conditioning on only in the room you are in, at ${t} or higher, until the sun is back. Thank you, it truly helps.`,
      note: `The batteries are running low. Please keep the air-conditioning on only in the room you are in, at ${t} or higher, and leave heavy appliances off until the sun is back. Thank you, it truly helps.`,
    },
  };
  for (const k of Object.keys(base)) Object.assign(base[k], cfg.texts?.[k]);
  return base;
}
