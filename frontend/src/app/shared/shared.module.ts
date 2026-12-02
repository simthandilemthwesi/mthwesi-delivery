import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { LoadingComponent } from '@shared/components/loading.component';
import { EmptyStateComponent } from '@shared/components/empty-state.component';
import { ErrorStateComponent } from '@shared/components/error-state.component';
import { InvoicePdfComponent } from '@shared/components/invoice-pdf.component';
import { MapViewComponent } from '@shared/components/map-view.component';
import { FileUploadComponent } from '@shared/components/file-upload.component';
import { RatingComponent } from '@shared/components/rating.component';
import { ChatWidgetComponent } from '@shared/components/chat-widget.component';

import { CurrencyFormatPipe } from '@shared/pipes/currency-format.pipe';
import { StatusLabelPipe } from '@shared/pipes/status-label.pipe';

import { ClickOutsideDirective } from '@shared/directives/click-outside.directive';

const DECLARABLES = [
  LoadingComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  InvoicePdfComponent,
  MapViewComponent,
  FileUploadComponent,
  RatingComponent,
  ChatWidgetComponent,

  CurrencyFormatPipe,
  StatusLabelPipe,

  ClickOutsideDirective,
];

@NgModule({
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    RouterModule,
    ...DECLARABLES,
  ],
  exports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    RouterModule,
    ...DECLARABLES,
  ],
})
export class SharedModule {}
