import { Tag } from 'primereact/tag';
import { bookingStatusLabel, bookingStatusSeverity } from '../../utils/bookingStatus';

/** Booking status as a coloured tag with its text label (colour is never the only cue). */
export default function StatusTag({ status }: { status: string }) {
  return <Tag value={bookingStatusLabel(status)} severity={bookingStatusSeverity(status)} />;
}
