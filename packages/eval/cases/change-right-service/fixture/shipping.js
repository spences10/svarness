// The email sent when an order leaves the warehouse.
export function shipping_subject(order) {
	return `Order ${order.status}`;
}

export function shipping_body(order) {
	return `Order ${order.id} is on its way.`;
}
