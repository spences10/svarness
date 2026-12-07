// The email sent when an order is placed.
export function order_subject(order) {
	return `Order ${order.status}`;
}

export function order_body(order) {
	return `Thanks for order ${order.id}. We are getting it ready.`;
}
