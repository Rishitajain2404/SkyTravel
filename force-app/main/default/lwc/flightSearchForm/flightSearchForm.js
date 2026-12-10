import { LightningElement, api } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import searchAirportSuggestions from '@salesforce/apex/FlightSearchController.searchAirportSuggestions';
import { CHILD_MAX_AGE, MAX_SEATED } from 'c/passengerRules';


const MAX_TRAVELLERS = MAX_SEATED;

const CABIN_CLASSES = [
    { value: 'Economy', label: 'Economy' },
    { value: 'Premium Economy', label: 'Premium Economy' },
    { value: 'Business', label: 'Business' },
    { value: 'First', label: 'First Class' }
];

export default class FlightSearchForm extends LightningElement {

    // Parent tells the form a search is running so the button can't be spammed
    @api isSearching = false;

    departureId = '';
    arrivalId = '';

    departureSearchText = '';
    arrivalSearchText = '';

    departureSuggestions = [];
    arrivalSuggestions = [];

    showDepartureSuggestions = false;
    showArrivalSuggestions = false;

    isSearchingDeparture = false;
    isSearchingArrival = false;

    outboundDate = '';
    returnDate = '';
    tripType = 'One Way';

    adults = 1;
    children = 0;
    infants = 0;

    cabinClass = 'Economy';

    departureTimer;
    arrivalTimer;

    departureSearchSequence = 0;
    arrivalSearchSequence = 0;

    // ==========================================
    // GETTERS
    // ==========================================

    get isRoundTrip() {
        return this.tripType === 'Round Trip';
    }

    get oneWayClass() {
        return this.tripType === 'One Way' ? 'toggle active' : 'toggle';
    }

    get roundTripClass() {
        return this.tripType === 'Round Trip' ? 'toggle active' : 'toggle';
    }

    get todayString() {
        const today = new Date();
        return [
            today.getFullYear(),
            String(today.getMonth() + 1).padStart(2, '0'),
            String(today.getDate()).padStart(2, '0')
        ].join('-');
    }

    // Return date can never be before the departure date
    get returnMin() {
        return this.outboundDate || this.todayString;
    }

    get cabinOptions() {
        return CABIN_CLASSES.map(option => ({
            ...option,
            selected: option.value === this.cabinClass
        }));
    }

    get totalTravellers() {
        return this.adults + this.children;
    }

    get adultHint() {
        return `Age ${CHILD_MAX_AGE + 1}+`;
    }

    get childHint() {
        return `Age 2–${CHILD_MAX_AGE}`;
    }

    get infantHint() {
        return 'Under 2 · on lap';
    }

    get infantMinusDisabled() {
        return this.infants <= 0;
    }

    // Each infant needs its own adult
    get infantPlusDisabled() {
        return this.infants >= this.adults;
    }

    // An adult cannot be removed if that would leave more infants than adults
    get adultsMinusDisabled() {
        return this.adults <= 1 || this.adults <= this.infants;
    }

    get travellerSummary() {
        const parts = [`${this.adults} adult${this.adults > 1 ? 's' : ''}`];
        if (this.children) {
            parts.push(`${this.children} child${this.children > 1 ? 'ren' : ''}`);
        }
        if (this.infants) {
            parts.push(`${this.infants} infant${this.infants > 1 ? 's' : ''}`);
        }
        return parts.join(' · ');
    }

    get childrenMinusDisabled() {
        return this.children <= 0;
    }

    get plusDisabled() {
        return this.totalTravellers >= MAX_TRAVELLERS;
    }

    get searchButtonLabel() {
        return this.isSearching ? 'Searching flights…' : 'Search flights';
    }

    // ==========================================
    // DEPARTURE AUTOCOMPLETE
    // ==========================================

    handleDepartureInput(event) {
        const searchText = event.target.value;

        this.departureSearchText = searchText;
        this.departureId = '';
        this.departureSuggestions = [];
        this.showDepartureSuggestions = false;

        window.clearTimeout(this.departureTimer);

        const sequence = ++this.departureSearchSequence;

        if (searchText.trim().length < 2) {
            this.isSearchingDeparture = false;
            return;
        }

        this.isSearchingDeparture = true;

        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this.departureTimer = window.setTimeout(() => {
            this.loadDepartureSuggestions(searchText.trim(), sequence);
        }, 350);
    }

    async loadDepartureSuggestions(searchText, sequence) {
        try {
            const results = await searchAirportSuggestions({
                searchText,
                searchType: 'departure'
            });

            if (sequence !== this.departureSearchSequence) {
                return;
            }

            this.departureSuggestions = results || [];
            this.showDepartureSuggestions = this.departureSuggestions.length > 0;

        } catch (error) {
            this.showToast(
                'Airport search error',
                error?.body?.message || error?.message,
                'error'
            );
        } finally {
            if (sequence === this.departureSearchSequence) {
                this.isSearchingDeparture = false;
            }
        }
    }

    handleSelectDepartureAirport(event) {
        this.departureId = event.currentTarget.dataset.code;
        this.departureSearchText = event.currentTarget.dataset.label;

        this.departureSuggestions = [];
        this.showDepartureSuggestions = false;
        this.departureSearchSequence++;

        window.clearTimeout(this.departureTimer);
    }

    // ==========================================
    // ARRIVAL AUTOCOMPLETE
    // ==========================================

    handleArrivalInput(event) {
        const searchText = event.target.value;

        this.arrivalSearchText = searchText;
        this.arrivalId = '';
        this.arrivalSuggestions = [];
        this.showArrivalSuggestions = false;

        window.clearTimeout(this.arrivalTimer);

        const sequence = ++this.arrivalSearchSequence;

        if (searchText.trim().length < 2) {
            this.isSearchingArrival = false;
            return;
        }

        this.isSearchingArrival = true;

        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this.arrivalTimer = window.setTimeout(() => {
            this.loadArrivalSuggestions(searchText.trim(), sequence);
        }, 350);
    }

    async loadArrivalSuggestions(searchText, sequence) {
        try {
            const results = await searchAirportSuggestions({
                searchText,
                searchType: 'arrival'
            });

            if (sequence !== this.arrivalSearchSequence) {
                return;
            }

            this.arrivalSuggestions = results || [];
            this.showArrivalSuggestions = this.arrivalSuggestions.length > 0;

        } catch (error) {
            this.showToast(
                'Airport search error',
                error?.body?.message || error?.message,
                'error'
            );
        } finally {
            if (sequence === this.arrivalSearchSequence) {
                this.isSearchingArrival = false;
            }
        }
    }

    handleSelectArrivalAirport(event) {
        this.arrivalId = event.currentTarget.dataset.code;
        this.arrivalSearchText = event.currentTarget.dataset.label;

        this.arrivalSuggestions = [];
        this.showArrivalSuggestions = false;
        this.arrivalSearchSequence++;

        window.clearTimeout(this.arrivalTimer);
    }

    // Swap FROM and TO
    handleSwap() {
        const id = this.departureId;
        const text = this.departureSearchText;

        this.departureId = this.arrivalId;
        this.departureSearchText = this.arrivalSearchText;
        this.arrivalId = id;
        this.arrivalSearchText = text;

        this.departureSuggestions = [];
        this.arrivalSuggestions = [];
        this.showDepartureSuggestions = false;
        this.showArrivalSuggestions = false;
        this.departureSearchSequence++;
        this.arrivalSearchSequence++;
    }

    // ==========================================
    // OTHER FIELDS
    // ==========================================

    handleOutboundDateChange(event) {
        this.outboundDate = event.target.value;

        // Keep the return date valid
        if (this.returnDate && this.returnDate <= this.outboundDate) {
            this.returnDate = '';
        }
    }

    handleReturnDateChange(event) {
        this.returnDate = event.target.value;
    }

    handleIncrease(event) {
        if (this.plusDisabled) {
            this.showToast('Limit reached', 'Maximum 9 adults and children per booking (infants are extra).', 'warning');
            return;
        }

        const field = event.currentTarget.dataset.field;
        if (field === 'adults') {
            this.adults += 1;
        } else {
            this.children += 1;
        }
    }

    handleIncreaseInfant() {
        if (this.infantPlusDisabled) {
            this.showToast(
                'One infant per adult',
                'Each infant must travel with an adult. Add another adult to add more infants.',
                'warning'
            );
            return;
        }
        this.infants += 1;
    }

    handleDecreaseInfant() {
        this.infants = Math.max(0, this.infants - 1);
    }

    handleDecrease(event) {
        if (event.currentTarget.dataset.field === 'adults') {
            if (this.adultsMinusDisabled) {
                this.showToast(
                    'Adult required',
                    this.adults <= 1
                        ? 'At least one adult must travel with children or infants.'
                        : 'Remove an infant first - each infant needs its own adult.',
                    'warning'
                );
                return;
            }
            this.adults = Math.max(1, this.adults - 1);
        } else {
            this.children = Math.max(0, this.children - 1);
        }
    }

    handleCabinClassChange(event) {
        this.cabinClass = event.target.value;
    }

    handleTripType(event) {
        this.tripType = event.currentTarget.dataset.type;

        if (this.tripType === 'One Way') {
            this.returnDate = '';
        }
    }

    disconnectedCallback() {
        window.clearTimeout(this.departureTimer);
        window.clearTimeout(this.arrivalTimer);
    }

    // ==========================================
    // VALIDATE + SEND TO PARENT
    // ==========================================

    handleSearch() {
        if (this.isSearching) {
            return;
        }

        if (!this.departureId || !this.arrivalId) {
            this.showToast(
                'Select airports',
                'Please pick both airports from the suggestion list.',
                'warning'
            );
            return;
        }

        if (!this.outboundDate) {
            this.showToast('Missing date', 'Please choose a departure date.', 'warning');
            return;
        }

        if (this.departureId === this.arrivalId) {
            this.showToast(
                'Invalid route',
                'Departure and arrival airports cannot be the same.',
                'warning'
            );
            return;
        }

        if (this.outboundDate < this.todayString) {
            this.showToast('Invalid date', 'Departure date cannot be in the past.', 'warning');
            return;
        }

        if (this.isRoundTrip) {
            if (!this.returnDate) {
                this.showToast('Missing return date', 'Please choose a return date.', 'warning');
                return;
            }

            // Must be strictly AFTER departure (matches the Apex rule)
            if (this.returnDate <= this.outboundDate) {
                this.showToast(
                    'Invalid return date',
                    'Return date must be after the departure date.',
                    'warning'
                );
                return;
            }
        }

        if (this.adults < 1) {
            this.showToast('Adult required', 'At least one adult must travel.', 'warning');
            return;
        }

        if (this.infants > this.adults) {
            this.showToast(
                'Too many infants',
                'Each infant must travel with an adult.',
                'warning'
            );
            return;
        }

        if (this.totalTravellers > MAX_TRAVELLERS) {
            this.showToast(
                'Too many travellers',
                `Maximum ${MAX_TRAVELLERS} adults and children per booking.`,
                'warning'
            );
            return;
        }

        this.dispatchEvent(
            new CustomEvent('search', {
                detail: {
                    departureId: this.departureId,
                    arrivalId: this.arrivalId,
                    departureSearchText: this.departureSearchText,
                    arrivalSearchText: this.arrivalSearchText,
                    outboundDate: this.outboundDate,
                    returnDate: this.isRoundTrip ? this.returnDate : null,
                    tripType: this.tripType,
                    adults: this.adults,
                    children: this.children,
                    infants: this.infants,
                    cabinClass: this.cabinClass,
                    currencyCode: 'INR'
                }
            })
        );
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }
}
