import { LightningElement, api } from 'lwc';

export default class MyBookings extends LightningElement {

    // Bookings are prepared by the parent (formatted dates, totals, status class)
    @api bookings = [];
    @api isLoading = false;
    @api errorMessage = '';

    // Id of the booking waiting for "are you sure?" confirmation
    confirmingId = null;
    selectedPassengerId = '';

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
            canPay: booking.Booking_Status__c === 'Pending',
            canCancel: !booking.isCancelled && !this.isConfirming(booking.Id),
            passengerOptions: (booking.Passengers__r || []).filter(p => p.Passenger_Status__c !== 'Cancelled').map(p => ({ label: `${p.First_Name__c} ${p.Last_Name__c} (${p.Passenger_Type__c})`, value: p.Id })),
            hasPassengerOptions: (booking.Passengers__r || []).some(p => p.Passenger_Status__c !== 'Cancelled'),
            noPassengerOptions: !(booking.Passengers__r || []).some(p => p.Passenger_Status__c !== 'Cancelled')
        }));
    }

    isConfirming(id) {
        return id === this.confirmingId;
    }

    handleCompletePayment(event) {
        this.dispatchEvent(
            new CustomEvent('completepayment', {
                detail: { bookingId: event.currentTarget.dataset.id }
            })
        );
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
        this.selectedPassengerId = '';
    }

    handlePassengerSelect(event) { this.selectedPassengerId = event.detail.value; }

    // Step 2: really cancel
    handleConfirmCancel(event) {
        const bookingId = event.currentTarget.dataset.id;
        if (!this.selectedPassengerId) return;
        const passengerId = this.selectedPassengerId;
        this.confirmingId = null;
        this.selectedPassengerId = '';

        this.dispatchEvent(
            new CustomEvent('cancelbooking', {
                detail: { bookingId, passengerId }
            })
        );
    }

    handleRefresh() {
        this.dispatchEvent(new CustomEvent('refreshbookings'));
    }
}
