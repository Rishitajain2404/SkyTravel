import { LightningElement, api } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

export default class PassengerDetails extends LightningElement {

    @api passengers = [];
    @api tripSummary = null;
    @api isLoading = false;

    get today() { return new Date().toISOString().slice(0, 10); }

    genderOptions = [
        { label: 'Male', value: 'Male' },
        { label: 'Female', value: 'Female' },
        { label: 'Other', value: 'Other' }
    ];

    get hasPassengers() {
        return Array.isArray(this.passengers) && this.passengers.length > 0;
    }

    get outbound() {
        return this.tripSummary?.outbound || {};
    }

    get returnFlight() {
        return this.tripSummary?.returnFlight || null;
    }

    get totalLabel() {
        return this.tripSummary?.totalLabel || '';
    }

    get travellerLabel() {
        return this.tripSummary?.travellerLabel || '';
    }

    get cabinClass() {
        return this.tripSummary?.cabinClass || '';
    }

    get confirmLabel() {
        return this.isLoading ? 'Booking…' : 'Confirm booking';
    }

    handleInputChange(event) {
        this.dispatchEvent(
            new CustomEvent('passengerchange', {
                detail: {
                    passengerId: Number(event.target.dataset.passengerId),
                    fieldName: event.target.dataset.field,
                    fieldValue: event.detail?.value ?? event.target.value
                }
            })
        );
    }

    handleConfirmBooking() {
        if (this.isLoading) {
            return;
        }

        const inputs = [
            ...this.template.querySelectorAll('lightning-input, lightning-combobox')
        ];

        let isValid = true;

        inputs.forEach(input => {
            if (!input.reportValidity()) {
                isValid = false;
            }
        });

        if (!isValid) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Missing details',
                    message: 'Please complete all required traveller details.',
                    variant: 'warning'
                })
            );
            return;
        }

        this.dispatchEvent(new CustomEvent('confirmbooking'));
    }

    handleCancelBooking() {
        this.dispatchEvent(new CustomEvent('cancelbooking'));
    }
}
