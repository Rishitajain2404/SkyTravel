import { LightningElement, api } from 'lwc';

export default class MyBookings extends LightningElement {

    // Bookings are prepared by the parent (formatted dates, totals, status class)
    @api bookings = [];
    @api isLoading = false;
    @api errorMessage = '';

    // Id of the booking waiting for "are you sure?" confirmation
    confirmingId = null;

    get hasBookings() {
        return Array.isArray(this.bookings) && this.bookings.length > 0;
    }

    get showEmptyState() {
        return !this.isLoading && !this.errorMessage && !this.hasBookings;
    }

    get showError() {
        return !this.isLoading && Boolean(this.errorMessage);
    }

    get bookingCountLabel() {
        const count = this.bookings.length;
        return count + (count === 1 ? ' booking' : ' bookings');
    }

    get displayBookings() {
        return (this.bookings || []).map(booking => ({
            ...booking,
            isConfirming: booking.Id === this.confirmingId,
            canCancel: !booking.isCancelled && !this.isConfirming(booking.Id)
        }));
    }

    isConfirming(id) {
        return id === this.confirmingId;
    }

    handleViewTicket(event) {
        this.dispatchEvent(
            new CustomEvent('viewticket', {
                detail: { bookingId: event.currentTarget.dataset.id }
            })
        );
    }

    // Step 1: ask for confirmation (no browser confirm() popup)
    handleAskCancel(event) {
        this.confirmingId = event.currentTarget.dataset.id;
    }

    handleKeepBooking() {
        this.confirmingId = null;
    }

    // Step 2: really cancel
    handleConfirmCancel(event) {
        const bookingId = event.currentTarget.dataset.id;
        this.confirmingId = null;

        this.dispatchEvent(
            new CustomEvent('cancelbooking', {
                detail: { bookingId }
            })
        );
    }

    handleRefresh() {
        this.dispatchEvent(new CustomEvent('refreshbookings'));
    }
}
