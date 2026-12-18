// Share one formatter across list rows and refreshes; dates always use Beijing time.
const formatter = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Shanghai",
});

export const agendaDate = (value: number) => formatter.format(value);
