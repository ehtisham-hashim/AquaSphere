/** Today's date as YYYY-MM-DD in Pakistan time, whatever time zone the device is set to */
export const todayDateKey = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());
