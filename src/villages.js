// Координати для погоди (lat/lon) можна уточнити
export const villages = {
  dmytrivka: { name: "Дмитрівка", short: "Дмитрівка", queue: "5.2", lat: 50.91, lon: 25.27 },
  pozharky: { name: "Пожарки", short: "Пожарки", queue: "1.1", lat: 50.91, lon: 25.27 },
  rozhyshche: {
    name: "Рожище, вул. Промислова, 89",
    short: "Рожище",
    queue: "5.2",
    lat: 50.91,
    lon: 25.27,
  },
  // Рожище, вул. Набережна, будинки 107, 109, 115, 119, 121: черга 1.2
  rozhyshche_nab: {
    name: "Рожище, вул. Набережна (107, 109, 115, 119, 121)",
    short: "Рожище, Набережна",
    queue: "1.2",
    lat: 50.91,
    lon: 25.27,
  },
  vinnytsia: {
    name: "Вінниця, вул. Міклера 34 (протитуберкульозна лікарня, корпус 1)",
    short: "Вінниця",
    queue: "2.2",
    region: "vinnytsia", // графік Вінницяобленерго (JSON на GitHub), а не Волиньобленерго
    lat: 49.2331,
    lon: 28.4682,
  },
}

export const villageIds = Object.keys(villages)
