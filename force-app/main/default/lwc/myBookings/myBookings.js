import { LightningElement, api } from 'lwc';
import { ageOn, typeForAge, companionViolation } from 'c/passengerRules';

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
        return (this.bookings || []).map(booking => {
            const travelDate = booking.Departure_Date_Time__c
                ? String(booking.Departure_Date_Time__c).substring(0, 10)
                : null;

            // Type from date of birth (also right for older records)
            const typeOf = p =>
                p.Date_of_Birth__c && travelDate
                    ? typeForAge(ageOn(p.Date_of_Birth__c, travelDate))
                    : p.Passenger_Type__c || 'Adult';

            const active = (booking.Passengers__r || []).filter(
                p => p.Passenger_Status__c !== 'Cancelled'
            );

            // A passenger can leave only if the others stay valid:
            // children/infants need an adult, each infant needs its own adult.
            const canLeave = passenger => {
                const rest = active.filter(p => p.Id !== passenger.Id);
                if (rest.length === 0) {
                    return true;
                }
                const count = t => rest.filter(p => typeOf(p) === t).length;
                return !companionViolation(count('Adult'), count('Child'), count('Infant'));
            };

            const options = active
                .filter(canLeave)
                .map(p => ({
                    label: `${p.First_Name__c} ${p.Last_Name__c} (${typeOf(p)})`,
                    value: p.Id
                }));

            const blocked = active.length - options.length;

            return {
                ...booking,
                isConfirming: booking.Id === this.confirmingId,
                canPay: booking.Booking_Status__c === 'Pending',
                canCancel: !booking.isCancelled && booking.Id !== this.confirmingId,
                passengerOptions: options,
                hasLoneAdultRule: blocked > 0,
                noPassengerOptions: options.length === 0
            };
        });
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

    handleCancelEntire(event) {
        const bookingId = event.currentTarget.dataset.id;
        this.confirmingId = null;
        this.selectedPassengerId = '';

        this.dispatchEvent(
            new CustomEvent('cancelentirebooking', { detail: { bookingId } })
        );
    }

    handleRefresh() {
        this.dispatchEvent(new CustomEvent('refreshbookings'));
    }
}
