import { error } from '@sveltejs/kit';
import { items } from '#lib/items';

export function load({ params }) {
	const item = items.find((i) => i.id === params.id);
	if (!item) error(404, 'No such plan');
	return { item };
}
