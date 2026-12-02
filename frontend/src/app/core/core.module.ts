import { Provider } from '@angular/core';
import { AuthService } from '@app/core/services/auth.service';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';
import { CartService } from '@app/core/services/cart.service';
import { PaymentService } from '@app/core/services/payment.service';
import { MapService } from '@app/core/services/map.service';
import { SmartReplyService } from '@app/core/services/smart-reply.service';

export const CORE_PROVIDERS: Provider[] = [
  AuthService,
  FirestoreService,
  NotificationService,
  CartService,
  PaymentService,
  MapService,
  SmartReplyService,
];
