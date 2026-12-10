import { LightningElement, api } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import {
    TYPE_INFO,
    dobBounds,
    dobMessages,
    ageOn,
    typeForAge,
    companionViolation,
    countTypes
} from 'c/passengerRules';

export default class PassengerDetails extends LightningElement {

    @api passengers = [];
    @api tripSummary = null;
    @api isLoading = false;

    get travelDate() {
        return this.tripSummary?.travelDate || '';
    }

    // Each traveller card with the DOB range its type allows
    get displayPassengers() {
        return (this.passengers || []).map(passenger => {
            const bounds = dobBounds(passenger.passengerType, this.travelDate);
            const messages = dobMessages(passenger.passengerType);
            const info = TYPE_INFO[passenger.passengerType] || TYPE_INFO.Adult;
            const age = passenger.dateOfBirth
                ? ageOn(passenger.dateOfBirth, this.travelDate)
                : null;

            return {
                ...passenger,
                dobMin: bounds.min,
                dobMax: bounds.max,
                dobUnder: messages.under,
                dobOver: messages.over,
                typeRange: info.range,
                pillClass: 'type-pill type-' + String(passenger.passengerType).toLowerCase(),
                ageNote: age === null ? '' : 'Age on travel date: ' + age,
                dobHelp:
                    passenger.passengerType === 'Adult'
                        ? 'Must be ' + info.range.replace('Age ', '')
                        : 'Must be ' + info.range.toLowerCase()
            };
        });
    }

    get ruleSummary() {
        const counts = countTypes(this.passengers || [], p => p.passengerType);
        const parts = [counts.Adult + ' adult' + (counts.Adult === 1 ? '' : 's')];
        if (counts.Child) {
            parts.push(counts.Child + ' child' + (counts.Child === 1 ? '' : 'ren'));
        }
        if (counts.Infant) {
            parts.push(counts.Infant + ' infant' + (counts.Infant === 1 ? '' : 's'));
        }
        return parts.join(' · ');
    }

    get hasDependants() {
        const counts = countTypes(this.passengers || [], p => p.passengerType);
        return counts.Child + counts.Infant > 0;
    }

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

        // Date of birth must match the traveller type (age on travel date)
        const typeError = (this.passengers || []).find(passenger => {
            if (!passenger.dateOfBirth) {
                return false;
            }
            return (
                typeForAge(ageOn(passenger.dateOfBirth, this.travelDate)) !==
                passenger.passengerType
            );
        });

        if (typeError) {
            isValid = false;
        }

        const counts = countTypes(this.passengers || [], p => p.passengerType);
        const companionError = companionViolation(counts.Adult, counts.Child, counts.Infant);

        if (companionError) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Booking not allowed',
                    message: companionError,
                    variant: 'error'
                })
            );
            return;
        }

        if (!isValid) {
            this.dispatchEvent(
                new ShowToastEvent({
                    title: 'Missing details',
                    message: typeError ? 'Traveller ' + typeError.number + ': the date of birth does not match the ' + typeError.passengerType + ' ticket type.' : 'Please complete all required traveller details.',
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
