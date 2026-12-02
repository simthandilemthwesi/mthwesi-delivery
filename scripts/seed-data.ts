import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'mthwesidelivery-dev';

function initFirebase() {
  if (getApps().length === 0) {
    const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (serviceAccountPath && fs.existsSync(serviceAccountPath)) {
      const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf-8'));
      initializeApp({ credential: require('firebase-admin').credential.cert(serviceAccount) });
    } else {
      initializeApp({ projectId: PROJECT_ID });
    }
  }
  return getFirestore();
}

const db = initFirebase();

async function seed() {
  const now = Timestamp.now();
  const in7Days = new Date(Date.now() + 7 * 86400000);
  const in30Days = new Date(Date.now() + 30 * 86400000);
  const lastMonth = new Date(Date.now() - 30 * 86400000);

  console.log(`Seeding Firestore (project: ${PROJECT_ID})...\n`);

  // ===== Users =====
  console.log('Creating test users...');
  const users = [
    { id: 'admin-001', email: 'admin@mthwesidelivery.co.za', displayName: 'System Admin', role: 'admin', phone: '+27710000001', createdAt: now },
    { id: 'cust-001', email: 'customer@example.com', displayName: 'Thabo Mokoena', role: 'customer', phone: '+27710000002', createdAt: now },
    { id: 'cust-002', email: 'linda@example.com', displayName: 'Linda Nkosi', role: 'customer', phone: '+27710000003', createdAt: now },
    { id: 'driver-001', email: 'driver@mthwesidelivery.co.za', displayName: 'Sipho Zulu', role: 'driver', phone: '+27710000004', createdAt: now },
    { id: 'driver-002', email: 'nomsa@mthwesidelivery.co.za', displayName: 'Nomsa Dlamini', role: 'driver', phone: '+27710000005', createdAt: now },
    { id: 'merchant-001', email: 'info@tasteofafrica.co.za', displayName: 'Taste of Africa', role: 'merchant', phone: '+27710000006', createdAt: now },
    { id: 'merchant-002', email: 'info@freshmart.co.za', displayName: 'FreshMart Grocery', role: 'merchant', phone: '+27710000007', createdAt: now },
    { id: 'merchant-003', email: 'info@techworld.co.za', displayName: 'TechWorld Retail', role: 'merchant', phone: '+27710000008', createdAt: now },
    { id: 'support-001', email: 'support@mthwesidelivery.co.za', displayName: 'Support Agent', role: 'support', phone: '+27710000009', createdAt: now },
  ];

  const batch = db.batch();
  for (const user of users) {
    const ref = db.collection('users').doc(user.id);
    batch.set(ref, user);
  }
  await batch.commit();
  console.log(`  ✓ ${users.length} users created`);

  // ===== Merchants =====
  console.log('Creating merchants...');
  const merchants = [
    {
      id: 'merchant-001',
      name: 'Taste of Africa',
      ownerId: 'merchant-001',
      status: 'active',
      isActive: true,
      description: 'Authentic South African cuisine with a modern twist',
      cuisineType: 'African',
      deliveryFee: 35,
      minOrder: 100,
      estimatedPrepTime: 25,
      phone: '+27710000006',
      address: {
        street: '123 Mandela Street',
        city: 'Johannesburg',
        province: 'Gauteng',
        postalCode: '2001',
      },
      coordinates: { lat: -26.2041, lng: 28.0473 },
      operatingHours: {
        monday: { open: '08:00', close: '22:00' },
        tuesday: { open: '08:00', close: '22:00' },
        wednesday: { open: '08:00', close: '22:00' },
        thursday: { open: '08:00', close: '22:00' },
        friday: { open: '08:00', close: '23:00' },
        saturday: { open: '09:00', close: '23:00' },
        sunday: { open: '10:00', close: '21:00' },
      },
      logo: 'https://firebasestorage.googleapis.com/v0/b/mthwesidelivery.appspot.com/o/merchants%2Fmerchant-001%2Flogo.png',
      createdAt: now,
    },
    {
      id: 'merchant-002',
      name: 'FreshMart Grocery',
      ownerId: 'merchant-002',
      status: 'active',
      isActive: true,
      description: 'Fresh produce, dairy, and everyday essentials',
      cuisineType: 'Groceries',
      deliveryFee: 25,
      minOrder: 50,
      estimatedPrepTime: 15,
      phone: '+27710000007',
      address: {
        street: '456 Oak Avenue',
        city: 'Cape Town',
        province: 'Western Cape',
        postalCode: '8001',
      },
      coordinates: { lat: -33.9249, lng: 18.4241 },
      operatingHours: {
        monday: { open: '07:00', close: '21:00' },
        tuesday: { open: '07:00', close: '21:00' },
        wednesday: { open: '07:00', close: '21:00' },
        thursday: { open: '07:00', close: '21:00' },
        friday: { open: '07:00', close: '21:00' },
        saturday: { open: '08:00', close: '20:00' },
        sunday: { open: '09:00', close: '18:00' },
      },
      logo: 'https://firebasestorage.googleapis.com/v0/b/mthwesidelivery.appspot.com/o/merchants%2Fmerchant-002%2Flogo.png',
      createdAt: now,
    },
    {
      id: 'merchant-003',
      name: 'TechWorld Retail',
      ownerId: 'merchant-003',
      status: 'active',
      isActive: true,
      description: 'Electronics, gadgets, and tech accessories',
      cuisineType: 'Retail',
      deliveryFee: 45,
      minOrder: 200,
      estimatedPrepTime: 30,
      phone: '+27710000008',
      address: {
        street: '789 Tech Park',
        city: 'Durban',
        province: 'KwaZulu-Natal',
        postalCode: '4001',
      },
      coordinates: { lat: -29.8587, lng: 31.0218 },
      operatingHours: {
        monday: { open: '09:00', close: '19:00' },
        tuesday: { open: '09:00', close: '19:00' },
        wednesday: { open: '09:00', close: '19:00' },
        thursday: { open: '09:00', close: '19:00' },
        friday: { open: '09:00', close: '20:00' },
        saturday: { open: '09:00', close: '17:00' },
        sunday: { open: '10:00', close: '15:00' },
      },
      logo: 'https://firebasestorage.googleapis.com/v0/b/mthwesidelivery.appspot.com/o/merchants%2Fmerchant-003%2Flogo.png',
      createdAt: now,
    },
  ];

  const merchantBatch = db.batch();
  for (const merchant of merchants) {
    const ref = db.collection('merchants').doc(merchant.id);
    merchantBatch.set(ref, merchant);
  }
  await merchantBatch.commit();
  console.log(`  ✓ ${merchants.length} merchants created`);

  // ===== Menu Items =====
  console.log('Creating menu items...');
  const menuItems = [
    // Taste of Africa menu
    { merchantId: 'merchant-001', items: [
      { id: 'item-001', name: 'Bunny Chow', description: 'Half loaf of bread filled with spicy curry', price: 85, category: 'Main', image: 'https://firebasestorage.googleapis.com/v0/b/mthwesidelivery.appspot.com/o/merchants%2Fmerchant-001%2Fmenu%2Fbunny-chow.jpg', isAvailable: true, prepTime: 15 },
      { id: 'item-002', name: 'Bobotie', description: 'Spiced minced meat baked with egg topping', price: 95, category: 'Main', image: '', isAvailable: true, prepTime: 20 },
      { id: 'item-003', name: 'Chakalaka & Pap', description: 'Spicy vegetable relish with maize porridge', price: 65, category: 'Main', image: '', isAvailable: true, prepTime: 10 },
      { id: 'item-004', name: 'Boerewors Roll', description: 'Traditional South African sausage in a roll', price: 55, category: 'Fast Food', image: '', isAvailable: true, prepTime: 8 },
      { id: 'item-005', name: 'Malva Pudding', description: 'Sweet apricot pudding with custard', price: 45, category: 'Dessert', image: '', isAvailable: true, prepTime: 5 },
      { id: 'item-006', name: 'Rooibos Tea', description: 'Traditional South African herbal tea', price: 25, category: 'Beverage', image: '', isAvailable: true, prepTime: 2 },
    ]},
    // FreshMart Grocery menu
    { merchantId: 'merchant-002', items: [
      { id: 'item-101', name: 'Fresh Fruit Basket', description: 'Seasonal mixed fruit selection', price: 120, category: 'Produce', image: '', isAvailable: true, prepTime: 5 },
      { id: 'item-102', name: 'Vegetable Pack', description: 'Mixed vegetables for the week', price: 85, category: 'Produce', image: '', isAvailable: true, prepTime: 5 },
      { id: 'item-103', name: 'Free Range Eggs (6-pack)', description: 'Farm fresh free range eggs', price: 45, category: 'Dairy', image: '', isAvailable: true, prepTime: 2 },
      { id: 'item-104', name: 'Organic Milk (2L)', description: 'Fresh organic full cream milk', price: 35, category: 'Dairy', image: '', isAvailable: true, prepTime: 2 },
      { id: 'item-105', name: 'Whole Wheat Bread', description: 'Freshly baked whole wheat loaf', price: 22, category: 'Bakery', image: '', isAvailable: true, prepTime: 2 },
      { id: 'item-106', name: 'Grocery Combo', description: 'Rice, maize meal, oil, sugar, and tea', price: 250, category: 'Pantry', image: '', isAvailable: true, prepTime: 5 },
    ]},
    // TechWorld Retail menu
    { merchantId: 'merchant-003', items: [
      { id: 'item-201', name: 'Bluetooth Speaker', description: 'Portable wireless speaker with 12h battery', price: 499, category: 'Electronics', image: '', isAvailable: true, prepTime: 5 },
      { id: 'item-202', name: 'USB-C Hub', description: '7-in-1 USB-C multiport adapter', price: 349, category: 'Accessories', image: '', isAvailable: true, prepTime: 5 },
      { id: 'item-203', name: 'Wireless Mouse', description: 'Ergonomic wireless mouse', price: 199, category: 'Accessories', image: '', isAvailable: true, prepTime: 5 },
      { id: 'item-204', name: 'Screen Protector Kit', description: 'Tempered glass screen protector', price: 89, category: 'Accessories', image: '', isAvailable: true, prepTime: 2 },
      { id: 'item-205', name: 'Phone Stand', description: 'Adjustable aluminum phone stand', price: 129, category: 'Accessories', image: '', isAvailable: true, prepTime: 2 },
    ]},
  ];

  for (const merchant of menuItems) {
    const menuBatch = db.batch();
    for (const item of merchant.items) {
      const ref = db.collection('merchants').doc(merchant.merchantId).collection('menu').doc(item.id);
      menuBatch.set(ref, { ...item, createdAt: now });
    }
    await menuBatch.commit();
    console.log(`  ✓ ${merchant.items.length} menu items for merchant ${merchant.merchantId}`);
  }

  // ===== Coupons =====
  console.log('Creating coupons...');
  const coupons = [
    { id: 'coupon-001', code: 'MTH-WELCOME-5', type: 'percentage', value: 10, validFrom: lastMonth, validUntil: in30Days, usageLimit: 1000, usedCount: 45, minOrderAmount: 100, isActive: true, campaignId: 'camp-welcome', createdAt: now },
    { id: 'coupon-002', code: 'MTH-FIRST-7', type: 'fixed', value: 50, validFrom: lastMonth, validUntil: in7Days, usageLimit: 500, usedCount: 123, minOrderAmount: 200, isActive: true, campaignId: 'camp-first-order', createdAt: now },
    { id: 'coupon-003', code: 'MTH-FREE-DELIVERY', type: 'freeDelivery', value: 0, validFrom: lastMonth, validUntil: in30Days, usageLimit: 200, usedCount: 67, minOrderAmount: 150, isActive: true, campaignId: 'camp-delivery', createdAt: now },
    { id: 'coupon-004', code: 'MTH-SPECIAL-3', type: 'percentage', value: 20, validFrom: lastMonth, validUntil: in7Days, usageLimit: 100, usedCount: 34, minOrderAmount: 300, isActive: true, campaignId: 'camp-weekend', createdAt: now },
  ];

  const couponBatch = db.batch();
  for (const coupon of coupons) {
    const ref = db.collection('coupons').doc(coupon.id);
    couponBatch.set(ref, coupon);
  }
  await couponBatch.commit();
  console.log(`  ✓ ${coupons.length} coupons created`);

  // ===== Delivery Zones =====
  console.log('Creating delivery zones...');
  const zones = [
    {
      id: 'zone-jhb',
      name: 'Johannesburg Metro',
      center: { lat: -26.2041, lng: 28.0473 },
      radiusKm: 15,
      baseFee: 25,
      feePerKm: 8,
      isActive: true,
      createdAt: now,
    },
    {
      id: 'zone-cpt',
      name: 'Cape Town Metro',
      center: { lat: -33.9249, lng: 18.4241 },
      radiusKm: 12,
      baseFee: 25,
      feePerKm: 8,
      isActive: true,
      createdAt: now,
    },
    {
      id: 'zone-dbn',
      name: 'Durban Metro',
      center: { lat: -29.8587, lng: 31.0218 },
      radiusKm: 10,
      baseFee: 25,
      feePerKm: 7,
      isActive: true,
      createdAt: now,
    },
  ];

  const zoneBatch = db.batch();
  for (const zone of zones) {
    const ref = db.collection('deliveryZones').doc(zone.id);
    zoneBatch.set(ref, zone);
  }
  await zoneBatch.commit();
  console.log(`  ✓ ${zones.length} delivery zones created`);

  // ===== Orders (sample) =====
  console.log('Creating sample orders...');
  const orders = [
    {
      id: 'order-001',
      userId: 'cust-001',
      merchantId: 'merchant-001',
      driverId: 'driver-001',
      items: [
        { itemId: 'item-001', name: 'Bunny Chow', quantity: 2, unitPrice: 85, subtotal: 170 },
        { itemId: 'item-006', name: 'Rooibos Tea', quantity: 2, unitPrice: 25, subtotal: 50 },
      ],
      subtotal: 220,
      deliveryFee: 35,
      total: 255,
      status: 'delivered',
      deliveryAddress: {
        street: '15 Peace Street',
        city: 'Johannesburg',
        province: 'Gauteng',
        postalCode: '2001',
      },
      coordinates: { lat: -26.1952, lng: 28.0345 },
      paymentMethod: 'card',
      paymentStatus: 'paid',
      createdAt: new Date(Date.now() - 86400000 * 2),
      deliveredAt: new Date(Date.now() - 86400000 * 2 + 3600000),
    },
    {
      id: 'order-002',
      userId: 'cust-001',
      merchantId: 'merchant-002',
      items: [
        { itemId: 'item-101', name: 'Fresh Fruit Basket', quantity: 1, unitPrice: 120, subtotal: 120 },
        { itemId: 'item-103', name: 'Free Range Eggs (6-pack)', quantity: 2, unitPrice: 45, subtotal: 90 },
        { itemId: 'item-105', name: 'Whole Wheat Bread', quantity: 1, unitPrice: 22, subtotal: 22 },
      ],
      subtotal: 232,
      deliveryFee: 25,
      total: 257,
      status: 'inTransit',
      driverId: 'driver-002',
      deliveryAddress: {
        street: '15 Peace Street',
        city: 'Johannesburg',
        province: 'Gauteng',
        postalCode: '2001',
      },
      coordinates: { lat: -26.1952, lng: 28.0345 },
      paymentMethod: 'wallet',
      paymentStatus: 'paid',
      createdAt: new Date(Date.now() - 3600000),
    },
    {
      id: 'order-003',
      userId: 'cust-002',
      merchantId: 'merchant-003',
      items: [
        { itemId: 'item-201', name: 'Bluetooth Speaker', quantity: 1, unitPrice: 499, subtotal: 499 },
        { itemId: 'item-203', name: 'Wireless Mouse', quantity: 1, unitPrice: 199, subtotal: 199 },
      ],
      subtotal: 698,
      deliveryFee: 45,
      total: 743,
      status: 'pending',
      deliveryAddress: {
        street: '42 Harbour Road',
        city: 'Durban',
        province: 'KwaZulu-Natal',
        postalCode: '4001',
      },
      coordinates: { lat: -29.8627, lng: 31.0251 },
      paymentMethod: 'card',
      paymentStatus: 'pending',
      createdAt: now,
    },
  ];

  const orderBatch = db.batch();
  for (const order of orders) {
    const ref = db.collection('orders').doc(order.id);
    orderBatch.set(ref, order);
  }
  await orderBatch.commit();
  console.log(`  ✓ ${orders.length} sample orders created`);

  // ===== Support Tickets (sample) =====
  console.log('Creating sample support tickets...');
  const tickets = [
    {
      id: 'ticket-001',
      userId: 'cust-001',
      assignedAgentId: 'support-001',
      subject: 'Delivery delay - Order #001',
      description: 'My order was delivered 30 minutes later than estimated.',
      status: 'resolved',
      priority: 'medium',
      category: 'delivery',
      createdAt: new Date(Date.now() - 86400000),
      updatedAt: new Date(Date.now() - 43200000),
    },
    {
      id: 'ticket-002',
      userId: 'cust-002',
      subject: 'Wrong item received',
      description: 'I ordered a Bluetooth speaker but received a different model.',
      status: 'open',
      priority: 'high',
      category: 'order',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const ticketBatch = db.batch();
  for (const ticket of tickets) {
    const ref = db.collection('supportTickets').doc(ticket.id);
    ticketBatch.set(ref, ticket);
  }
  await ticketBatch.commit();
  console.log(`  ✓ ${tickets.length} support tickets created`);

  console.log('\n========================================');
  console.log('  Seed complete!');
  console.log('========================================');
  console.log('  Collections seeded:');
  console.log('    - users (9)');
  console.log('    - merchants (3)');
  console.log('    - merchants/{id}/menu (17 items)');
  console.log('    - coupons (4)');
  console.log('    - deliveryZones (3)');
  console.log('    - orders (3)');
  console.log('    - supportTickets (2)');
  console.log('========================================\n');

  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
