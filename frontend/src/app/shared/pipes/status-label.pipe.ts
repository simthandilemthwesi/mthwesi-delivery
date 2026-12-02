import { Pipe, PipeTransform } from '@angular/core';

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: 'Pending', color: 'badge-warning' },
  confirmed: { label: 'Confirmed', color: 'badge-info' },
  preparing: { label: 'Preparing', color: 'badge-info' },
  ready: { label: 'Ready', color: 'badge-info' },
  picked_up: { label: 'Picked Up', color: 'badge-info' },
  in_transit: { label: 'In Transit', color: 'badge-info' },
  delivered: { label: 'Delivered', color: 'badge-success' },
  completed: { label: 'Completed', color: 'badge-success' },
  cancelled: { label: 'Cancelled', color: 'badge-danger' },
  refunded: { label: 'Refunded', color: 'badge-danger' },
  failed: { label: 'Failed', color: 'badge-danger' },
  active: { label: 'Active', color: 'badge-success' },
  inactive: { label: 'Inactive', color: 'badge-danger' },
  suspended: { label: 'Suspended', color: 'badge-danger' },
  approved: { label: 'Approved', color: 'badge-success' },
  rejected: { label: 'Rejected', color: 'badge-danger' },
  review: { label: 'Under Review', color: 'badge-warning' },
  draft: { label: 'Draft', color: 'badge-warning' },
  published: { label: 'Published', color: 'badge-success' },
  archived: { label: 'Archived', color: 'badge-info' },
  online: { label: 'Online', color: 'badge-success' },
  offline: { label: 'Offline', color: 'badge-danger' },
  busy: { label: 'Busy', color: 'badge-warning' },
  available: { label: 'Available', color: 'badge-success' },
};

@Pipe({
  name: 'statusLabel',
  standalone: true,
})
export class StatusLabelPipe implements PipeTransform {
  transform(value: string | null | undefined, format: 'label' | 'color' = 'label'): string {
    if (!value) return format === 'label' ? 'Unknown' : 'badge-info';

    const normalized = value.toLowerCase().replace(/\s+/g, '_');
    const status = STATUS_LABELS[normalized];

    if (!status) {
      return format === 'label'
        ? value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : 'badge-info';
    }

    return format === 'label' ? status.label : status.color;
  }
}
