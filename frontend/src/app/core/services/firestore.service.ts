import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  collectionData,
  docData,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  QueryConstraint,
  DocumentReference,
  CollectionReference,
  DocumentData,
  writeBatch,
  runTransaction,
  Transaction,
  serverTimestamp,
  Timestamp,
  QueryDocumentSnapshot,
  addDoc,
  WithFieldValue,
} from '@angular/fire/firestore';
import { from, of, Observable } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

@Injectable({ providedIn: 'root' })
export class FirestoreService {
  private firestore = inject(Firestore);

  getDoc<T>(path: string): Observable<T | null> {
    const docRef = doc(this.firestore, path) as DocumentReference<T>;
    return from(getDoc(docRef)).pipe(
      map((snap: any) => {
        if (snap.exists()) {
          return { id: snap.id, ...snap.data() } as unknown as T;
        }
        return null;
      }),
      catchError((error: any) => {
        console.error(`Error getting document at ${path}:`, error);
        throw error;
      })
    );
  }

  getDocOnce<T>(path: string): Promise<T | null> {
    const docRef = doc(this.firestore, path) as DocumentReference<T>;
    return getDoc(docRef).then((snap) => {
      if (snap.exists()) {
        return { id: snap.id, ...snap.data() } as unknown as T;
      }
      return null;
    });
  }

  setDoc<T>(path: string, data: WithFieldValue<T>): Observable<void> {
    const docRef = doc(this.firestore, path);
    return from(
      setDoc(docRef, { ...data as any, updatedAt: serverTimestamp() }, { merge: false })
    ).pipe(
      catchError((error: any) => {
        console.error(`Error setting document at ${path}:`, error);
        throw error;
      })
    );
  }

  updateDoc<T>(path: string, data: Partial<T>): Observable<void> {
    const docRef = doc(this.firestore, path);
    return from(
      updateDoc(docRef, { ...data as any, updatedAt: serverTimestamp() })
    ).pipe(
      catchError((error: any) => {
        console.error(`Error updating document at ${path}:`, error);
        throw error;
      })
    );
  }

  deleteDoc(path: string): Observable<void> {
    const docRef = doc(this.firestore, path);
    return from(deleteDoc(docRef)).pipe(
      catchError((error: any) => {
        console.error(`Error deleting document at ${path}:`, error);
        throw error;
      })
    );
  }

  addDoc<T>(path: string, data: WithFieldValue<T>): Observable<string> {
    const collectionRef = collection(this.firestore, path) as CollectionReference<T>;
    return from(
      addDoc(collectionRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() } as any)
    ).pipe(
      map((docRef: any) => docRef.id),
      catchError((error: any) => {
        console.error(`Error adding document to ${path}:`, error);
        throw error;
      })
    );
  }

  getCollection<T>(
    path: string,
    constraints: QueryConstraint[] = []
  ): Observable<T[]> {
    const collectionRef = collection(this.firestore, path) as CollectionReference<T>;
    const q = constraints.length > 0 ? query(collectionRef, ...constraints) : collectionRef;
    return collectionData(q, { idField: 'id' }) as Observable<T[]>;
  }

  getCollectionOnce<T>(
    path: string,
    constraints: QueryConstraint[] = []
  ): Promise<(T & { id: string })[]> {
    const collectionRef = collection(this.firestore, path) as CollectionReference<T>;
    const q = constraints.length > 0 ? query(collectionRef, ...constraints) : collectionRef;
    return getDocs(q).then((snapshot) =>
      snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as T & { id: string }))
    );
  }

  docObserver<T>(path: string): Observable<T | null> {
    const docRef = doc(this.firestore, path) as DocumentReference<T>;
    return docData(docRef, { idField: 'id' }).pipe(
      map((data) => data as T | null)
    );
  }

  collectionObserver<T>(path: string, constraints: QueryConstraint[] = []): Observable<T[]> {
    const collectionRef = collection(this.firestore, path) as CollectionReference<T>;
    const q = constraints.length > 0 ? query(collectionRef, ...constraints) : collectionRef;
    return collectionData(q, { idField: 'id' }) as Observable<T[]>;
  }

  whereEquals(field: string, value: any): QueryConstraint {
    return where(field, '==', value);
  }

  whereIn(field: string, values: any[]): QueryConstraint {
    return where(field, 'in', values);
  }

  whereGreaterThan(field: string, value: any): QueryConstraint {
    return where(field, '>', value);
  }

  whereLessThan(field: string, value: any): QueryConstraint {
    return where(field, '<', value);
  }

  orderByField(field: string, direction: 'asc' | 'desc' = 'asc'): QueryConstraint {
    return orderBy(field, direction);
  }

  limitTo(n: number): QueryConstraint {
    return limit(n);
  }

  paginate(after: QueryDocumentSnapshot, n: number): QueryConstraint[] {
    return [startAfter(after), limit(n)];
  }

  runBatch(writes: { ref: string; type: 'set' | 'update' | 'delete'; data?: any }[]): Observable<void> {
    return from(
      new Promise<void>((resolve, reject) => {
        try {
          const batch = writeBatch(this.firestore);
          for (const write of writes) {
            const docRef = doc(this.firestore, write.ref);
            if (write.type === 'set') {
              batch.set(docRef, { ...write.data, updatedAt: serverTimestamp() });
            } else if (write.type === 'update') {
              batch.update(docRef, { ...write.data, updatedAt: serverTimestamp() });
            } else if (write.type === 'delete') {
              batch.delete(docRef);
            }
          }
          batch.commit().then(() => resolve());
        } catch (error) {
          reject(error);
        }
      })
    );
  }

  runTransaction<T>(updateFn: (transaction: Transaction) => Promise<T>): Observable<T> {
    return from(runTransaction(this.firestore, updateFn));
  }

  getServerTimestamp(): any {
    return serverTimestamp();
  }

  getTimestampFromDate(date: Date): Timestamp {
    return Timestamp.fromDate(date);
  }

  getDateFromTimestamp(timestamp: Timestamp): Date {
    return timestamp.toDate();
  }
}
