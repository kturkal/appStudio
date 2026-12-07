export interface Item {
	id: string;
	title: string;
	place: string;
	when: string;
	summary: string;
}

export const items: Item[] = [
	{ id: '1', title: 'Morning run', place: 'Riverside Park', when: 'Today, 7:00', summary: 'Easy five kilometres along the water.' },
	{ id: '2', title: 'Coffee with Sam', place: 'Corner Cafe', when: 'Today, 10:30', summary: 'Catch up and plan the trip.' },
	{ id: '3', title: 'Pottery class', place: 'Clay Studio', when: 'Tomorrow, 18:00', summary: 'Week three: glazing.' }
];
