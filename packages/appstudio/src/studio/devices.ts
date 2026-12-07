export interface Device {
	id: string;
	name: string;
	width: number;
	height: number;
	/** Corner radius of the screen, in CSS pixels. */
	radius: number;
}

export const DEVICES: Device[] = [
	{ id: 'iphone-15', name: 'iPhone 15', width: 393, height: 852, radius: 48 },
	{ id: 'iphone-se', name: 'iPhone SE', width: 375, height: 667, radius: 0 },
	{ id: 'pixel-8', name: 'Pixel 8', width: 412, height: 915, radius: 36 },
	{ id: 'ipad-mini', name: 'iPad mini', width: 744, height: 1133, radius: 24 }
];

export const deviceById = (id: string): Device => DEVICES.find((d) => d.id === id) ?? DEVICES[0];
