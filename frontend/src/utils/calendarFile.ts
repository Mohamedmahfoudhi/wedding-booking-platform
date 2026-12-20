/** Downloads an .ics file so a couple can add their booking to any calendar app. */
export function downloadEventFile(event: {
  uid: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime?: string | null; // HH:mm[:ss]
  endTime?: string | null;
  location?: string | null;
  description?: string;
}): void {
  const day = event.date.slice(0, 10).replace(/-/g, '');
  const time = (t: string) => t.slice(0, 5).replace(':', '') + '00';
  const escape = (text: string) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

  // Timed events use floating local time; otherwise an all-day event.
  const timing =
    event.startTime && event.endTime
      ? [`DTSTART:${day}T${time(event.startTime)}`, `DTEND:${day}T${time(event.endTime)}`]
      : (() => {
          const next = new Date(`${event.date.slice(0, 10)}T12:00:00`);
          next.setDate(next.getDate() + 1);
          const end = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
          return [`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${end}`];
        })();

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//WeddingBook//Booking//EN',
    'BEGIN:VEVENT',
    `UID:${event.uid}@weddingbook`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    ...timing,
    `SUMMARY:${escape(event.title)}`,
    ...(event.location ? [`LOCATION:${escape(event.location)}`] : []),
    ...(event.description ? [`DESCRIPTION:${escape(event.description)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.title.replace(/[^\w-]+/g, '-').slice(0, 40) || 'event'}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}
