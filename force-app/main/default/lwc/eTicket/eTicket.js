import { LightningElement, api } from 'lwc';

export default class ETicket extends LightningElement {

    @api ticket = {};

    get hasTicket() {
        return Boolean(this.ticket) && Object.keys(this.ticket).length > 0;
    }

    get hasPassengers() {
        return this.ticket?.passengers?.length > 0;
    }

    get passengerCount() {
        return this.ticket?.passengers?.length || 0;
    }

    get isRoundTrip() {
        return this.ticket?.tripType === 'Round Trip';
    }

    get statusClass() {
        const status = this.ticket?.bookingStatus;

        if (status === 'Confirmed') {
            return 'status-badge confirmed';
        }
        if (status === 'Cancelled') {
            return 'status-badge cancelled';
        }
        return 'status-badge pending';
    }

    // City names are only known for tickets created in this session;
    // saved tickets fall back to the airport / city code.
    get fromName() {
        return this.ticket?.departureCityName || this.ticket?.departureCity || '';
    }

    get toName() {
        return this.ticket?.destinationCityName || this.ticket?.destinationCity || '';
    }

    get showOutboundDuration() {
        return Boolean(this.ticket?.duration);
    }

    get showReturnDuration() {
        return Boolean(this.ticket?.returnDuration);
    }

    get outboundStopsLabel() {
        if (this.ticket?.stops === undefined || this.ticket?.stops === null) {
            return '';
        }
        const stops = Number(this.ticket.stops);
        return stops === 0 ? 'Non-stop' : stops + (stops === 1 ? ' stop' : ' stops');
    }

    get returnStopsLabel() {
        if (this.ticket?.returnStops === undefined || this.ticket?.returnStops === null) {
            return '';
        }
        const stops = Number(this.ticket.returnStops);
        return stops === 0 ? 'Non-stop' : stops + (stops === 1 ? ' stop' : ' stops');
    }

    // Total for the whole itinerary (outbound + return)
    get formattedPrice() {
        let total = this.ticket?.totalPrice;

        if (total === null || total === undefined) {
            total =
                Number(this.ticket?.price || 0) +
                (this.isRoundTrip ? Number(this.ticket?.returnPrice || 0) : 0);
        }

        if (!total && total !== 0) {
            return 'Not available';
        }

        const code = this.ticket?.currencyCode || 'INR';
        const symbols = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };

        return (symbols[code] || code + ' ') + Number(total).toLocaleString('en-IN');
    }

    handlePrint() {
        window.print();
    }

    handleClose() {
        this.dispatchEvent(new CustomEvent('closeticket'));
    }
}
