import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { FileUploadComponent, UploadedFile } from '@shared/components/file-upload.component';

@Component({
  selector: 'app-menu-item-form',
  standalone: true,
  imports: [RouterLink, FormsModule, FileUploadComponent],
  templateUrl: './menu-item-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuItemFormComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);

  isEdit = signal(false);
  itemId = '';

  name = '';
  description = '';
  price = 0;
  compareAtPrice = 0;
  category = '';
  images: string[] = [];
  dietaryTags: string[] = [];
  stockCount = 100;
  prepTime = 15;
  isAvailable = true;

  saving = signal(false);

  categories = ['Main Course', 'Beverages', 'Desserts', 'Sides', 'Specials', 'Breakfast', 'Lunch'];

  ngOnInit(): void {
    const id = this.route.snapshot.params['id'];
    if (id) {
      this.isEdit.set(true);
      this.itemId = id;
      this.loadItem(id);
    }
  }

  private loadItem(id: string): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    this.firestore.getDoc<any>(`merchants/${user.uid}/menu/${id}`).subscribe((item) => {
      if (item) {
        this.name = item.name || '';
        this.description = item.description || '';
        this.price = item.price || 0;
        this.compareAtPrice = item.compareAtPrice || 0;
        this.category = item.category || '';
        this.images = item.images || [];
        this.dietaryTags = item.dietaryTags || [];
        this.stockCount = item.stockCount || 0;
        this.prepTime = item.prepTime || 15;
        this.isAvailable = item.isAvailable ?? true;
      }
    });
  }

  toggleTag(tag: string): void {
    if (this.dietaryTags.includes(tag)) {
      this.dietaryTags = this.dietaryTags.filter((t) => t !== tag);
    } else {
      this.dietaryTags.push(tag);
    }
  }

  onImagesUploaded(files: UploadedFile[]): void {
    this.images = files.map((f) => f.url);
  }

  save(): void {
    if (!this.name.trim() || !this.price) {
      this.notificationService.warning('Name and price are required');
      return;
    }

    this.saving.set(true);
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.saving.set(false);
      return;
    }

    const data = {
      name: this.name,
      description: this.description,
      price: this.price,
      compareAtPrice: this.compareAtPrice,
      category: this.category,
      images: this.images,
      dietaryTags: this.dietaryTags,
      stockCount: this.stockCount,
      prepTime: this.prepTime,
      isAvailable: this.isAvailable,
    };

    const observable = this.isEdit()
      ? this.firestore.updateDoc(`merchants/${user.uid}/menu/${this.itemId}`, data)
      : this.firestore.addDoc<any>(`merchants/${user.uid}/menu`, data);

    observable.subscribe({
      next: () => {
        this.saving.set(false);
        this.notificationService.success(this.isEdit() ? 'Item updated!' : 'Item added!');
        this.router.navigate(['/merchant/menu']);
      },
      error: () => {
        this.saving.set(false);
        this.notificationService.error('Failed to save item');
      },
    });
  }
}
