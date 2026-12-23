// Public holidays in Indonesia that fall on a weekday, from Google's "Holidays in Indonesia" calendar (read 2026-12-23).
// Not counted as working days in Pulse or on the Sprint board. Joint holidays (cuti bersama) are included.
// Kept up to date by scripts/update_holidays.mjs. HOLIDAY_YEARS lists the years that are filled in.
// If the team works on one of these days, delete its line and add the date to HOLIDAYS_WORKED so it stays out.
window.HOLIDAY_YEARS = [2026, 2027];
window.HOLIDAYS_WORKED = [];
window.HOLIDAYS = {
  "2026-01-01": "New Year's Day",
  "2026-01-16": "Ascension of the Prophet Muhammad",
  "2026-02-16": "Chinese New Year (joint holiday)",
  "2026-02-17": "Chinese New Year's Day",
  "2026-03-18": "Nyepi (joint holiday)",
  "2026-03-19": "Nyepi",
  "2026-03-20": "Idul Fitri (joint holiday)",
  "2026-03-23": "Idul Fitri (joint holiday)",
  "2026-03-24": "Idul Fitri (joint holiday)",
  "2026-04-03": "Good Friday",
  "2026-05-01": "Labour Day",
  "2026-05-14": "Ascension Day of Jesus Christ",
  "2026-05-15": "Ascension Day of Jesus Christ (joint holiday)",
  "2026-05-27": "Idul Adha",
  "2026-05-28": "Idul Adha (joint holiday)",
  "2026-06-01": "Pancasila Day",
  "2026-06-16": "Islamic New Year",
  "2026-08-17": "Independence Day",
  "2026-08-25": "Maulid Nabi Muhammad",
  "2026-12-24": "Christmas Eve (joint holiday)",
  "2026-12-25": "Christmas Day",
  "2027-01-01": "New Year's Day",
  "2027-01-05": "Ascension of the Prophet Muhammad", // tentative, may still move
  "2027-02-05": "Chinese New Year (joint holiday)",
  "2027-03-08": "Nyepi",
  "2027-03-09": "Idul Fitri (joint holiday)",
  "2027-03-10": "Idul Fitri", // tentative, may still move
  "2027-03-11": "Idul Fitri", // tentative, may still move
  "2027-03-12": "Idul Fitri (joint holiday)",
  "2027-03-15": "Idul Fitri (joint holiday)",
  "2027-03-25": "Good Friday (joint holiday)",
  "2027-03-26": "Good Friday",
  "2027-05-06": "Ascension Day of Jesus Christ",
  "2027-05-17": "Idul Adha", // tentative, may still move
  "2027-05-18": "Idul Adha (joint holiday)",
  "2027-05-19": "Waisak Day (joint holiday)",
  "2027-05-20": "Waisak Day",
  "2027-06-01": "Pancasila Day",
  "2027-08-17": "Independence Day",
  "2027-12-24": "Christmas Eve (joint holiday)",
};
