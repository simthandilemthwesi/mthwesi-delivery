import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, inject } from '@angular/core';
import { Storage, ref, uploadBytesResumable, getDownloadURL } from '@angular/fire/storage';
import { Observable, from } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

export interface UploadedFile {
  url: string;
  name: string;
  size: number;
  type: string;
  path: string;
}

@Component({
  selector: 'app-file-upload',
  standalone: true,
  template: `
    <div
      class="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all duration-200"
      [class.border-surface-300]="!isDragOver"
      [class.border-brand-900]="isDragOver"
      [class.bg-brand-50]="isDragOver"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave()"
      (drop)="onDrop($event)"
    >
      <input
        #fileInput
        type="file"
        [accept]="acceptedTypes"
        [multiple]="multiple"
        class="hidden"
        (change)="onFileSelected($event)"
      />

      @if (!uploading) {
        <div class="flex flex-col items-center gap-3" (click)="fileInput.click()">
          <div class="w-12 h-12 rounded-full bg-surface-100 flex items-center justify-center">
            <svg class="w-6 h-6 text-surface-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
            </svg>
          </div>
          <div>
            <p class="text-sm font-medium text-surface-700">
              <span class="text-brand-700">Click to upload</span> or drag and drop
            </p>
            <p class="text-xs text-surface-400 mt-1">
              {{ acceptedTypes }} up to {{ maxSizeMB }}MB
            </p>
          </div>
        </div>
      } @else {
        <div class="flex flex-col items-center gap-3">
          <div class="w-full max-w-xs bg-surface-200 rounded-full h-2">
            <div
              class="bg-brand-900 h-2 rounded-full transition-all duration-300"
              [style.width.%]="uploadProgress"
            ></div>
          </div>
          <p class="text-sm text-surface-500">Uploading... {{ uploadProgress }}%</p>
        </div>
      }
    </div>

    @if (uploadedFiles.length > 0) {
      <div class="mt-4 space-y-2">
        @for (file of uploadedFiles; track file.path) {
          <div class="flex items-center justify-between p-3 bg-surface-50 rounded-lg">
            <div class="flex items-center gap-3 min-w-0">
              <span class="text-sm truncate">{{ file.name }}</span>
              <span class="text-xs text-surface-400">({{ (file.size / 1024).toFixed(1) }} KB)</span>
            </div>
            <button (click)="removeFile(file)" class="text-surface-400 hover:text-danger-500 transition-colors flex-shrink-0">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileUploadComponent {
  private storage = inject(Storage);

  @Input() acceptedTypes = '.pdf,.jpg,.jpeg,.png';
  @Input() maxSizeMB = 10;
  @Input() multiple = false;
  @Input() folder = 'uploads';
  @Output() filesUploaded = new EventEmitter<UploadedFile[]>();

  isDragOver = false;
  uploading = false;
  uploadProgress = 0;
  uploadedFiles: UploadedFile[] = [];

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  onDragLeave(): void {
    this.isDragOver = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;

    const files = event.dataTransfer?.files;
    if (files) {
      this.uploadFiles(Array.from(files));
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files) {
      this.uploadFiles(Array.from(input.files));
    }
  }

  private uploadFiles(files: File[]): void {
    const validFiles = files.filter((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase();
      const validExt = this.acceptedTypes.split(',').some((t) => t.trim().includes(ext || ''));
      const validSize = f.size <= this.maxSizeMB * 1024 * 1024;
      return validExt && validSize;
    });

    if (validFiles.length === 0) return;

    this.uploading = true;
    this.uploadProgress = 0;
    const uploads = validFiles.map((file) => this.uploadFile(file));

    Promise.all(uploads).then((results) => {
      this.uploadedFiles.push(...results);
      this.filesUploaded.emit(this.uploadedFiles);
      this.uploading = false;
    });
  }

  private uploadFile(file: File): Promise<UploadedFile> {
    const filePath = `${this.folder}/${Date.now()}_${file.name}`;
    const storageRef = ref(this.storage, filePath);
    const task = uploadBytesResumable(storageRef, file);

    return new Promise((resolve, reject) => {
      task.on(
        'state_changed',
        (snapshot) => {
          this.uploadProgress = Math.round(
            (snapshot.bytesTransferred / snapshot.totalBytes) * 100
          );
        },
        (error) => reject(error),
        async () => {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({
            url,
            name: file.name,
            size: file.size,
            type: file.type,
            path: filePath,
          });
        }
      );
    });
  }

  removeFile(file: UploadedFile): void {
    this.uploadedFiles = this.uploadedFiles.filter((f) => f.path !== file.path);
    this.filesUploaded.emit(this.uploadedFiles);
  }
}
