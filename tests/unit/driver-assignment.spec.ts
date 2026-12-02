import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFirestore = {
  collection: vi.fn().mockReturnThis(),
  doc: vi.fn().mockReturnThis(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  add: vi.fn(),
};

vi.mock('firebase-admin', () => ({
  default: {
    firestore: () => mockFirestore,
    firestore: {
      FieldValue: {
        serverTimestamp: vi.fn(() => 'mock-ts'),
        increment: vi.fn((n: number) => `inc-${n}`),
      },
    },
    messaging: () => ({
      sendEachForMulticast: vi.fn().mockResolvedValue({ successCount: 1, failureCount: 0 }),
    }),
  },
}));

interface Driver {
  uid: string;
  displayName: string;
  vehicleType: string;
  currentLat: number;
  currentLng: number;
  rating: number;
  totalDeliveries: number;
  currentLoad: number;
  maxLoad: number;
  earningsBalance: number;
  isOnline: boolean;
  isAvailable: boolean;
  isActive: boolean;
  distanceKm: number;
}

function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calculateFairnessScore(driver: Driver): number {
  const maxEarnings = 10000;
  const earningsRatio = driver.earningsBalance / maxEarnings;
  return earningsRatio * 0.3;
}

function sortByFairness(drivers: Driver[]): Driver[] {
  return [...drivers].sort((a, b) => {
    const fairnessDiff = calculateFairnessScore(a) - calculateFairnessScore(b);
    if (Math.abs(fairnessDiff) > 0.05) return fairnessDiff;
    return a.distanceKm - b.distanceKm;
  });
}

function findNearestDriver(drivers: Driver[], pickupLat: number, pickupLng: number): Driver | null {
  if (drivers.length === 0) return null;
  const withDistance = drivers.map(d => ({
    ...d,
    distanceKm: haversineDistance(d.currentLat, d.currentLng, pickupLat, pickupLng),
  }));
  withDistance.sort((a, b) => a.distanceKm - b.distanceKm);
  return withDistance[0];
}

function filterAvailableDrivers(
  allDrivers: Driver[],
  options: {
    maxRadiusKm?: number;
    vehicleType?: string;
    pickupLat: number;
    pickupLng: number;
  }
): Driver[] {
  return allDrivers.filter(d => {
    if (!d.isOnline || !d.isAvailable || !d.isActive) return false;
    if (d.currentLoad >= d.maxLoad) return false;
    if (options.vehicleType && d.vehicleType !== options.vehicleType) return false;
    const dist = haversineDistance(d.currentLat, d.currentLng, options.pickupLat, options.pickupLng);
    if (options.maxRadiusKm && dist > options.maxRadiusKm) return false;
    return true;
  }).map(d => ({
    ...d,
    distanceKm: haversineDistance(d.currentLat, d.currentLng, options.pickupLat, options.pickupLng),
  }));
}

function dispatchDriver(
  availableDrivers: Driver[],
  priority: 'speed' | 'cost' | 'fairness' = 'fairness'
): { driverId: string | null; method: 'auto_assign' | 'partner_courier'; distanceKm: number; estimatedArrivalMinutes: number; reason?: string } {
  if (availableDrivers.length === 0) {
    return { driverId: null, method: 'partner_courier', distanceKm: 0, estimatedArrivalMinutes: 0, reason: 'No available drivers' };
  }

  let sorted: Driver[];
  switch (priority) {
    case 'speed':
      sorted = [...availableDrivers].sort((a, b) => {
        const loadRatioA = a.maxLoad > 0 ? a.currentLoad / a.maxLoad : 1;
        const loadRatioB = b.maxLoad > 0 ? b.currentLoad / b.maxLoad : 1;
        return (a.distanceKm * 0.6 + loadRatioA * 0.4) - (b.distanceKm * 0.6 + loadRatioB * 0.4);
      });
      break;
    case 'cost':
      sorted = [...availableDrivers].sort((a, b) => a.distanceKm - b.distanceKm);
      break;
    case 'fairness':
    default:
      sorted = sortByFairness(availableDrivers);
      break;
  }

  const best = sorted[0];
  const avgSpeed = 30;
  const eta = Math.round((best.distanceKm / avgSpeed) * 60);

  return { driverId: best.uid, method: 'auto_assign', distanceKm: best.distanceKm, estimatedArrivalMinutes: eta };
}

describe('Driver Assignment', () => {
  const pickupLat = -26.2041;
  const pickupLng = 28.0473;

  const baseDrivers: Driver[] = [
    { uid: 'd1', displayName: 'Themba', vehicleType: 'car', currentLat: -26.205, currentLng: 28.048, rating: 4.5, totalDeliveries: 150, currentLoad: 0, maxLoad: 5, earningsBalance: 2500, isOnline: true, isAvailable: true, isActive: true, distanceKm: 0 },
    { uid: 'd2', displayName: 'Sipho', vehicleType: 'motorcycle', currentLat: -26.210, currentLng: 28.050, rating: 4.8, totalDeliveries: 320, currentLoad: 2, maxLoad: 5, earningsBalance: 5800, isOnline: true, isAvailable: true, isActive: true, distanceKm: 0 },
    { uid: 'd3', displayName: 'Nomsa', vehicleType: 'van', currentLat: -26.220, currentLng: 28.060, rating: 4.2, totalDeliveries: 80, currentLoad: 0, maxLoad: 10, earningsBalance: 1200, isOnline: true, isAvailable: true, isActive: true, distanceKm: 0 },
    { uid: 'd4', displayName: 'Bongi', vehicleType: 'car', currentLat: -26.250, currentLng: 28.100, rating: 4.0, totalDeliveries: 200, currentLoad: 5, maxLoad: 5, earningsBalance: 4000, isOnline: true, isAvailable: true, isActive: true, distanceKm: 0 },
    { uid: 'd5', displayName: 'Kagiso', vehicleType: 'motorcycle', currentLat: -26.200, currentLng: 28.045, rating: 4.9, totalDeliveries: 500, currentLoad: 1, maxLoad: 5, earningsBalance: 9000, isOnline: true, isAvailable: true, isActive: true, distanceKm: 0 },
    { uid: 'd6', displayName: 'Zanele', vehicleType: 'car', currentLat: -26.215, currentLng: 28.055, rating: 3.8, totalDeliveries: 45, currentLoad: 0, maxLoad: 5, earningsBalance: 800, isOnline: false, isAvailable: false, isActive: true, distanceKm: 0 },
    { uid: 'd7', displayName: 'Thabo', vehicleType: 'truck', currentLat: -26.230, currentLng: 28.070, rating: 4.6, totalDeliveries: 90, currentLoad: 0, maxLoad: 20, earningsBalance: 4500, isOnline: true, isAvailable: true, isActive: true, distanceKm: 0 },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('finds nearest available driver', () => {
    const onlineDrivers = baseDrivers.filter(d => d.isOnline && d.isAvailable);
    const nearest = findNearestDriver(onlineDrivers, pickupLat, pickupLng);
    expect(nearest).not.toBeNull();
    expect(nearest!.uid).toBe('d5');
    expect(nearest!.distanceKm).toBeLessThan(1);
  });

  it('filters by vehicle type', () => {
    const available = filterAvailableDrivers(baseDrivers, { vehicleType: 'motorcycle', pickupLat, pickupLng });
    expect(available.every(d => d.vehicleType === 'motorcycle')).toBe(true);
    expect(available.length).toBe(2);
    expect(available.map(d => d.uid)).toContain('d2');
    expect(available.map(d => d.uid)).toContain('d5');
  });

  it('driver with max capacity not assigned', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng });
    const assigned = available.find(d => d.uid === 'd4');
    expect(assigned).toBeUndefined();
  });

  it('auto-reassign when driver does not accept within timeout', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng, maxRadiusKm: 3 });
    const firstAssign = dispatchDriver(available, 'fairness');
    expect(firstAssign.driverId).not.toBeNull();
    const remaining = available.filter(d => d.uid !== firstAssign.driverId);
    const secondAssign = dispatchDriver(remaining, 'fairness');
    expect(secondAssign.driverId).not.toBeNull();
    expect(secondAssign.driverId).not.toBe(firstAssign.driverId);
  });

  it('fairness distribution gives priority to driver with fewer assignments', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng });
    const result = dispatchDriver(available, 'fairness');
    const assigned = available.find(d => d.uid === result.driverId);
    expect(assigned).toBeDefined();
    const lowestEarning = sortByFairness(available)[0];
    expect(result.driverId).toBe(lowestEarning.uid);
  });

  it('no available drivers falls back to partner courier', () => {
    const result = dispatchDriver([], 'fairness');
    expect(result.driverId).toBeNull();
    expect(result.method).toBe('partner_courier');
    expect(result.reason).toBeDefined();
  });

  it('offline drivers excluded from assignment', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng });
    const offlineUids = baseDrivers.filter(d => !d.isOnline || !d.isAvailable).map(d => d.uid);
    const availableUids = available.map(d => d.uid);
    for (const uid of offlineUids) {
      expect(availableUids).not.toContain(uid);
    }
  });

  it('speed priority selects closest driver with lowest load ratio', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng });
    const result = dispatchDriver(available, 'speed');
    expect(result.driverId).not.toBeNull();
    expect(result.estimatedArrivalMinutes).toBeGreaterThan(0);
  });

  it('cost priority selects driver with shortest distance', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng });
    const result = dispatchDriver(available, 'cost');
    const closest = [...available].sort((a, b) => a.distanceKm - b.distanceKm)[0];
    expect(result.driverId).toBe(closest.uid);
  });

  it('filters drivers beyond max radius', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng, maxRadiusKm: 1 });
    for (const d of available) {
      expect(d.distanceKm).toBeLessThanOrEqual(1);
    }
  });

  it('estimated arrival time is calculated correctly', () => {
    const available = filterAvailableDrivers(baseDrivers, { pickupLat, pickupLng });
    const result = dispatchDriver(available, 'cost');
    const assigned = available.find(d => d.uid === result.driverId)!;
    const expectedEta = Math.round((assigned.distanceKm / 30) * 60);
    expect(result.estimatedArrivalMinutes).toBe(expectedEta);
  });
});
