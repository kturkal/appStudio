export interface Device {
	id: string;
	name: string;
	group: 'iPhone' | 'Android' | 'Tablet';
	/** Viewport size in CSS pixels (points), portrait. */
	width: number;
	height: number;
	/** Corner radius of the screen, in CSS pixels. */
	radius: number;
}

export const DEVICES: Device[] = [
	{ id: 'iphone-17-pro-max', name: 'iPhone 17 Pro Max', group: 'iPhone', width: 440, height: 956, radius: 56 },
	{ id: 'iphone-17-pro', name: 'iPhone 17 / 17 Pro', group: 'iPhone', width: 402, height: 874, radius: 54 },
	{ id: 'iphone-air', name: 'iPhone Air', group: 'iPhone', width: 420, height: 912, radius: 56 },
	{ id: 'iphone-16-pro-max', name: 'iPhone 16 Pro Max', group: 'iPhone', width: 440, height: 956, radius: 56 },
	{ id: 'iphone-16-pro', name: 'iPhone 16 Pro', group: 'iPhone', width: 402, height: 874, radius: 54 },
	{ id: 'iphone-16-plus', name: 'iPhone 16 Plus / 15 Plus / 15 Pro Max', group: 'iPhone', width: 430, height: 932, radius: 52 },
	{ id: 'iphone-15', name: 'iPhone 16 / 15 / 15 Pro', group: 'iPhone', width: 393, height: 852, radius: 48 },
	{ id: 'iphone-14-plus', name: 'iPhone 14 Plus / 13 Pro Max', group: 'iPhone', width: 428, height: 926, radius: 50 },
	{ id: 'iphone-14', name: 'iPhone 16e / 14 / 13', group: 'iPhone', width: 390, height: 844, radius: 44 },
	{ id: 'iphone-13-mini', name: 'iPhone 13 mini', group: 'iPhone', width: 375, height: 812, radius: 40 },
	{ id: 'iphone-se', name: 'iPhone SE', group: 'iPhone', width: 375, height: 667, radius: 0 },
	{ id: 'pixel-8', name: 'Pixel 8', group: 'Android', width: 412, height: 915, radius: 36 },
	{ id: 'ipad-mini', name: 'iPad mini', group: 'Tablet', width: 744, height: 1133, radius: 24 }
];

export const DEVICE_GROUPS = ['iPhone', 'Android', 'Tablet'] as const;

export const deviceById = (id: string): Device => DEVICES.find((d) => d.id === id) ?? DEVICES.find((d) => d.id === 'iphone-15')!;
