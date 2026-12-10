import { LightningElement } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import {
    ageOn,
    typeForAge,
    companionViolation,
    countTypes,
    CHILD_MAX_AGE,
    MAX_SEATED
} from 'c/passengerRules';

import searchFlights from '@salesforce/apex/FlightSearchController.searchFlights';
import searchReturnFlights from '@salesforce/apex/FlightSearchController.searchReturnFlights';
import saveSearchHistory from '@salesforce/apex/FlightSearchController.saveSearchHistory';

import createBooking from '@salesforce/apex/FlightBookingController.createBooking';
import getMyBookings from '@salesforce/apex/FlightBookingController.getMyBookings';
import requestCancellation from '@salesforce/apex/FlightBookingController.requestCancellation';
import cancelPassenger from '@salesforce/apex/FlightBookingController.cancelPassenger';
import getBookingDetails from '@salesforce/apex/FlightBookingController.getBookingDetails';


import createOrder from '@salesforce/apex/RazorpayPaymentController.createOrder';
import verifyPayment from '@salesforce/apex/RazorpayPaymentController.verifyPayment';
import getPaymentStatus from '@salesforce/apex/RazorpayPaymentController.getPaymentStatus';

// ==========================================
// The whole journey is ONE "step" at a time.
// This replaces the old pile of show/hide booleans,
// which is what caused the blank / half-hidden screens.
// ==========================================
const STEP_SEARCH = 'search';
const STEP_RETURN = 'return';
const STEP_PASSENGERS = 'passengers';
const STEP_PAYMENT = 'payment';
const STEP_TICKET = 'ticket';
const STEP_BOOKINGS = 'bookings';
const CURRENCY_SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };

export default class FlightSearch extends LightningElement {

    pendingPaymentData = null;
        // Loading flags
    step = STEP_SEARCH;
    isLoading = false;
    isReturnLoading = false;
    isBooking = false;
    isAwaitingPayment = false;
    paymentAttempted = false;
    paymentPopup = null;
    paymentTimer = null;
    cancelWaiting = null;
    isLoadingBookings = false;

    // Search criteria (filled by the search form)
    departureId = '';
    arrivalId = '';
    departureSearchText = '';
    arrivalSearchText = '';
    outboundDate = '';
    returnDate = '';
    tripType = 'One Way';
    adults = 1;
    children = 0;
    infants = 0;
    cabinClass = 'Economy';
    currencyCode = 'INR';

    // Results
    flights = [];
    returnFlights = [];
    selectedFlight = null;
    selectedReturnFlight = null;

    hasSearched = false;
    hasReturnSearched = false;
    errorMessage = '';
    returnErrorMessage = '';

    searchSequence = 0;
    returnSearchSequence = 0;

    // Booking + ticket
    bookingPassengers = [];
    ticketDetails = {};

    // My bookings
    bookings = [];
    bookingsError = '';

    // ==========================================
    // STEP GETTERS
    // ==========================================

    get showSearchStep() {
        return this.step === STEP_SEARCH;
    }

    get showReturnStep() {
        return this.step === STEP_RETURN;
    }

    get showPassengerStep() {
        return this.step === STEP_PASSENGERS;
    }
    get showPaymentStep() {
    return this.step === STEP_PAYMENT;
}

    get showTicketStep() {
        return this.step === STEP_TICKET;
    }

    get showBookingsStep() {
        return this.step === STEP_BOOKINGS;
    }

    // The search step is hidden with CSS (not destroyed) so the
    // search form keeps what the user typed when they come back.
    get searchStepClass() {
        return this.showSearchStep ? 'step-wrap' : 'step-wrap is-hidden';
    }

  get showStepper() {
    return (
        this.step === STEP_RETURN ||
        this.step === STEP_PASSENGERS ||
        this.step === STEP_PAYMENT ||
        this.step === STEP_TICKET
    );
}

    get isRoundTrip() {
        return this.tripType === 'Round Trip';
    }

    get searchNavClass() {
        return this.step === STEP_BOOKINGS ? 'nav-button' : 'nav-button active';
    }

    get bookingsNavClass() {
        return this.step === STEP_BOOKINGS ? 'nav-button active' : 'nav-button';
    }

    // ==========================================
    // LABELS FOR CHILD COMPONENTS
    // ==========================================

    get travellerLabel() {
        const total = this.adults + this.children + this.infants;
        const base = total + (total === 1 ? ' traveller' : ' travellers');
        return this.infants
            ? base + ' (incl. ' + this.infants + (this.infants === 1 ? ' infant)' : ' infants)')
            : base;
    }

    get outboundHeading() {
        return this.isRoundTrip
            ? 'Choose your outbound flight'
            : 'Available flights';
    }

    get outboundSubheading() {
        return [
            this.departureId + ' → ' + this.arrivalId,
            this.formatDateLabel(this.outboundDate),
            this.travellerLabel
        ].join('  ·  ');
    }

    get outboundButtonLabel() {
        return this.isRoundTrip ? 'Select' : 'Book now';
    }

    get returnSubheading() {
        return [
            this.arrivalId + ' → ' + this.departureId,
            this.formatDateLabel(this.returnDate),
            this.travellerLabel
        ].join('  ·  ');
    }

get stepperItems() {
    const items = this.isRoundTrip
        ? [
            [STEP_SEARCH, 'Outbound'],
            [STEP_RETURN, 'Return'],
            [STEP_PASSENGERS, 'Travellers'],
            [STEP_PAYMENT, 'Payment'],
            [STEP_TICKET, 'E-ticket']
        ]
        : [
            [STEP_SEARCH, 'Flight'],
            [STEP_PASSENGERS, 'Travellers'],
            [STEP_PAYMENT, 'Payment'],
            [STEP_TICKET, 'E-ticket']
        ];

    const currentIndex = items.findIndex(item => item[0] === this.step);

    return items.map((item, index) => {
        let state = '';

        if (index < currentIndex) {
            state = ' done';
        } else if (index === currentIndex) {
            state = ' active';
        }

        return {
            key: item[0],
            label: item[1],
            marker: index < currentIndex ? '✓' : String(index + 1),
            className: 'stepper-item' + state
        };
    });
}

    // Everything the passenger page needs to show the trip + total
    get tripSummary() {
        if (!this.selectedFlight) {
            return null;
        }

        const outbound = this.selectedFlight;
        const returnFlight = this.isRoundTrip
            ? this.selectedReturnFlight
            : null;

        const perPersonFare = Number(outbound.rawPrice || 0) +
            Number(returnFlight ? returnFlight.rawPrice || 0 : 0);
        const payablePassengers = (this.bookingPassengers || []).filter(passenger =>
            passenger.dateOfBirth ? this.getAgeInYears(passenger.dateOfBirth) >= 2 : true
        ).length;
        const total = perPersonFare * (payablePassengers || (Number(this.adults || 1) + Number(this.children || 0)));

        return {
            isRoundTrip: Boolean(returnFlight),
            outbound,
            returnFlight,
            travellerLabel: this.travellerLabel,
            travelDate: this.outboundDate,
            cabinClass: this.cabinClass,
            totalLabel: this.formatMoney(total, this.currencyCode)
        };
    }
get payablePassengerCount() {
    const count = (this.bookingPassengers || []).filter(passenger =>
        passenger.dateOfBirth
            ? this.getAgeInYears(passenger.dateOfBirth) >= 2
            : true
    ).length;

    return count || (Number(this.adults || 1) + Number(this.children || 0));
}

get outboundFareLabel() {
    const total = Number(this.selectedFlight?.rawPrice || 0)
        * this.payablePassengerCount;

    return this.formatMoney(total, this.currencyCode);
}

get returnFareLabel() {
    if (!this.selectedReturnFlight) {
        return '—';
    }

    const total = Number(this.selectedReturnFlight.rawPrice || 0)
        * this.payablePassengerCount;

    return this.formatMoney(total, this.currencyCode);
}

get totalFareLabel() {
    const outbound = Number(this.selectedFlight?.rawPrice || 0);
    const returning = Number(this.selectedReturnFlight?.rawPrice || 0);

    return this.formatMoney(
        (outbound + returning) * this.payablePassengerCount,
        this.currencyCode
    );
}
    // ==========================================
    // NAVIGATION
    // ==========================================

    handleGoHome() {
        this.step = STEP_SEARCH;
        this.scrollTo('.page-top');
    }

    scrollTo(selector) {
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        requestAnimationFrame(() => {
            const element = this.template.querySelector(selector);
            if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    }

    // ==========================================
    // SEARCH FORM -> PARENT
    // ==========================================

    handleSearchRequest(event) {
        const details = event.detail;

        this.departureId = details.departureId;
        this.arrivalId = details.arrivalId;
        this.departureSearchText = details.departureSearchText;
        this.arrivalSearchText = details.arrivalSearchText;
        this.outboundDate = details.outboundDate;
        this.returnDate = details.returnDate;
        this.tripType = details.tripType;
        this.adults = Number(details.adults);
        this.children = Number(details.children);
        this.infants = Number(details.infants || 0);
        this.cabinClass = details.cabinClass;
        this.currencyCode = details.currencyCode || 'INR';

        this.handleSearch();
    }

    // ==========================================
    // SEARCH OUTBOUND FLIGHTS
    // ==========================================

    async handleSearch() {
        const sequence = ++this.searchSequence;

        // Reset everything from the previous search
        this.step = STEP_SEARCH;
        this.errorMessage = '';
        this.flights = [];
        this.hasSearched = false;
        this.returnFlights = [];
        this.hasReturnSearched = false;
        this.returnErrorMessage = '';
        this.selectedFlight = null;
        this.selectedReturnFlight = null;
        this.bookingPassengers = [];
        this.ticketDetails = {};

        this.isLoading = true;
        this.scrollTo('.results-anchor');

        try {
            const request = {
                departureId: this.departureId,
                arrivalId: this.arrivalId,
                outboundDate: this.outboundDate,
                returnDate: this.isRoundTrip ? this.returnDate : null,
                tripType: this.tripType,
                adults: this.adults,
                children: this.children,
                infants: this.infants,
                cabinClass: this.cabinClass,
                currencyCode: this.currencyCode
            };

            const response = await searchFlights({ request });

            if (sequence !== this.searchSequence) {
                return;
            }

            this.flights = this.formatFlights(
                response,
                this.departureSearchText,
                this.arrivalSearchText
            );
            this.hasSearched = true;

            if (this.flights.length === 0) {
                this.errorMessage = 'No bookable flights were found for this search.';
            }

            // Save history in the background - never block the results on it
            saveSearchHistory({
                departureId: this.departureId,
                arrivalId: this.arrivalId,
                outboundDate: this.outboundDate,
                returnDate: this.isRoundTrip ? this.returnDate : null,
                tripType: this.tripType,
                adults: this.adults,
                children: this.children,
                infants: this.infants,
                cabinClass: this.cabinClass,
                currencyCode: this.currencyCode,
                departureAirport: this.departureSearchText,
                arrivalAirport: this.arrivalSearchText,
                departureCity: this.cityFromLabel(this.departureSearchText),
                destinationCity: this.cityFromLabel(this.arrivalSearchText)
            }).catch(historyError => {
                // eslint-disable-next-line no-console
                console.error('Search history save failed:', historyError);
                this.showToast(
                    'Search history not saved',
                    historyError?.body?.message ||
                        historyError?.message ||
                        'Flights were found, but the search history record could not be saved.',
                    'warning'
                );
            });

        } catch (error) {
            if (sequence !== this.searchSequence) {
                return;
            }
            this.hasSearched = true;
            this.errorMessage =
                error?.body?.message ||
                error?.message ||
                'Something went wrong while searching flights.';
        } finally {
            if (sequence === this.searchSequence) {
                this.isLoading = false;
            }
        }
    }

    // ==========================================
    // FORMAT FLIGHT RESULTS
    // ==========================================

    formatFlights(response, fromText, toText) {
        return (response || [])
            // A flight without a price cannot be booked (Apex rejects it)
            .filter(flight => flight.price !== null && flight.price !== undefined)
            .map((flight, index) => {
                const currency = flight.currencyCode || this.currencyCode;
                const departureDate = String(flight.departureDateTime || '').substring(0, 10);
                const arrivalDate = String(flight.arrivalDateTime || '').substring(0, 10);
                const dayDiff = this.dayDifference(departureDate, arrivalDate);

                return {
                    ...flight,
                    providerFlightId: flight.id,
                    id: String(index),
                    rawPrice: Number(flight.price),
                    price: Number(flight.price).toLocaleString('en-IN'),
                    priceLabel: this.formatMoney(flight.price, currency),
                    currencyCode: currency,
                    departureCity: this.cityFromLabel(fromText) || flight.departureAirport,
                    destinationCity: this.cityFromLabel(toText) || flight.arrivalAirport,
                    departureDateLabel: this.formatDateLabel(departureDate),
                    nextDayLabel: dayDiff > 0 ? '+' + dayDiff : ''
                };
            });
    }

    // ==========================================
    // SELECT OUTBOUND FLIGHT  ("Book now" / "Select")
    // ==========================================

    async handleFlightSelect(event) {
        const flightId = event?.detail?.flightId;

        this.selectedFlight = this.flights.find(
            flight => String(flight.id) === String(flightId)
        );

        if (!this.selectedFlight) {
            this.showToast('Error', 'Unable to select this flight. Please search again.', 'error');
            return;
        }

        if (!this.isRoundTrip) {
            this.selectedReturnFlight = null;
            this.openPassengerForm();
            return;
        }

        await this.loadReturnFlights();
    }

    // ==========================================
    // SEARCH RETURN FLIGHTS
    // ==========================================

    async loadReturnFlights() {
        const sequence = ++this.returnSearchSequence;

        // Switch to the dedicated return-flight page IMMEDIATELY
        // so the user always sees something happening.
        this.step = STEP_RETURN;
        this.isReturnLoading = true;
        this.returnErrorMessage = '';
        this.returnFlights = [];
        this.hasReturnSearched = false;
        this.selectedReturnFlight = null;
        this.scrollTo('.page-top');

        try {
            const response = await searchReturnFlights({
                request: {
                    departureId: this.departureId,
                    arrivalId: this.arrivalId,
                    outboundDate: this.outboundDate,
                    returnDate: this.returnDate,
                    tripType: 'Round Trip',
                    adults: this.adults,
                    children: this.children,
                    infants: this.infants,
                    cabinClass: this.cabinClass,
                    currencyCode: this.currencyCode
                }
            });

            if (sequence !== this.returnSearchSequence) {
                return;
            }

            if (!Array.isArray(response)) {
                throw new Error('Invalid return flight response received from server.');
            }

            // Return leg goes arrival -> departure, so the labels are swapped
            this.returnFlights = this.formatFlights(
                response,
                this.arrivalSearchText,
                this.departureSearchText
            );
            this.hasReturnSearched = true;

            if (this.returnFlights.length === 0) {
                this.returnErrorMessage =
                    'No return flights were found for the selected date. Try a different return date.';
            }

        } catch (error) {
            if (sequence !== this.returnSearchSequence) {
                return;
            }
            this.hasReturnSearched = true;
            this.returnErrorMessage =
                error?.body?.message ||
                error?.message ||
                'Unable to search return flights.';
        } finally {
            if (sequence === this.returnSearchSequence) {
                this.isReturnLoading = false;
            }
        }
    }

    // ==========================================
    // SELECT RETURN FLIGHT
    // ==========================================

    handleReturnFlightSelect(event) {
        const flightId = event?.detail?.flightId;

        const chosen = this.returnFlights.find(
            flight => String(flight.id) === String(flightId)
        );

        if (!chosen) {
            this.showToast('Error', 'Unable to select the return flight.', 'error');
            return;
        }

        // Return flight must leave after the outbound flight lands
        if (
            this.selectedFlight?.arrivalInstant &&
            chosen.departureInstant &&
            new Date(chosen.departureInstant) <= new Date(this.selectedFlight.arrivalInstant)
        ) {
            this.showToast(
                'Choose a later flight',
                'Your return flight must depart after your outbound flight arrives.',
                'warning'
            );
            return;
        }

        this.selectedReturnFlight = chosen;
        this.openPassengerForm();
    }

    handleChangeOutbound() {
        this.returnSearchSequence++;
        this.isReturnLoading = false;
        this.selectedReturnFlight = null;
        this.step = STEP_SEARCH;
        this.scrollTo('.results-anchor');
    }

    // ==========================================
    // PASSENGER FORM
    // ==========================================

    openPassengerForm() {
        const passengers = [];
        let passengerNumber = 1;

        const addPassengers = (count, type) => {
            for (let i = 0; i < count; i++) {
                passengers.push({
                    id: passengerNumber,
                    number: passengerNumber,
                    passengerType: type,
                    firstName: '',
                    lastName: '',
                    email: '',
                    phone: '',
                    gender: '',
                    dateOfBirth: ''
                });
                passengerNumber++;
            }
        };

        addPassengers(this.adults, 'Adult');
        addPassengers(this.children, 'Child');
        addPassengers(this.infants, 'Infant');

        this.bookingPassengers = passengers;
        this.step = STEP_PASSENGERS;
        this.scrollTo('.page-top');
    }

    handlePassengerChange(event) {
        const { passengerId, fieldName, fieldValue } = event.detail;

        this.bookingPassengers = this.bookingPassengers.map(passenger => {
            if (Number(passenger.id) === Number(passengerId)) {
                return {
                    ...passenger,
                    [fieldName]: fieldName === 'gender'
                        ? String(fieldValue || '').trim()
                        : fieldValue
                };
            }
            return passenger;
        });
    }

    // "Back" on the passenger page
    handleBackFromPassengers() {
        if (this.isRoundTrip && this.returnFlights.length > 0) {
            this.selectedReturnFlight = null;
            this.step = STEP_RETURN;
        } else {
            this.step = STEP_SEARCH;
        }
        this.scrollTo('.page-top');
    }

    // ==========================================
    // CONFIRM BOOKING
    // ==========================================

    getAgeInYears(dateOfBirth) {
        if (!dateOfBirth) return 0;
        return ageOn(dateOfBirth, this.outboundDate);
    }

async handleConfirmBooking() {
    if (this.isBooking) {
        return;
    }

    if (!this.selectedFlight) {
        this.showToast('No flight selected', 'Please select a flight.', 'warning');
        return;
    }

    if (this.isRoundTrip && !this.selectedReturnFlight) {
        this.showToast('Return flight not selected', 'Please select your return flight.', 'warning');
        return;
    }

    const incompletePassenger = this.bookingPassengers.some(passenger =>
        !String(passenger.firstName || '').trim() ||
        !String(passenger.lastName || '').trim() ||
        !String(passenger.email || '').trim() ||
        !String(passenger.phone || '').trim() ||
        !String(passenger.gender || '').trim() ||
        !String(passenger.dateOfBirth || '').trim()
    );

    if (!this.bookingPassengers.length || incompletePassenger) {
        this.showToast(
            'Missing passenger details',
            'Please complete all passenger details, including gender.',
            'warning'
        );
        return;
    }

    // ---- age / companion rules (same rules the server enforces) ----
    const typeProblem = this.bookingPassengers.find(passenger => {
        const actual = typeForAge(this.getAgeInYears(passenger.dateOfBirth));
        return actual !== passenger.passengerType;
    });

    if (typeProblem) {
        const actual = typeForAge(this.getAgeInYears(typeProblem.dateOfBirth));
        this.showToast(
            'Date of birth does not match',
            'Traveller ' + typeProblem.number + ' is booked as ' +
                typeProblem.passengerType + ' but the date of birth makes them ' +
                actual + '. Adult: ' + (CHILD_MAX_AGE + 1) + '+, Child: 2-' +
                CHILD_MAX_AGE + ', Infant: under 2.',
            'error'
        );
        return;
    }

    const counts = countTypes(this.bookingPassengers, p => p.passengerType);
    const companionError = companionViolation(counts.Adult, counts.Child, counts.Infant);

    if (companionError) {
        this.showToast('Booking not allowed', companionError, 'error');
        return;
    }

    if (counts.Adult + counts.Child > MAX_SEATED) {
        this.showToast('Too many travellers', 'Maximum ' + MAX_SEATED + ' adults and children per booking.', 'error');
        return;
    }

    const seen = new Set();
    for (const passenger of this.bookingPassengers) {
        const key = [passenger.firstName, passenger.lastName, passenger.dateOfBirth]
            .map(v => String(v || '').trim().toLowerCase()).join('|');
        if (seen.has(key)) {
            this.showToast(
                'Duplicate traveller',
                passenger.firstName + ' ' + passenger.lastName + ' has been added more than once.',
                'error'
            );
            return;
        }
        seen.add(key);
    }

    this.isBooking = true;

    try {
        const flight = this.selectedFlight;
        const returnFlight = this.isRoundTrip
            ? this.selectedReturnFlight
            : null;

        if (!flight.departureInstant || !flight.arrivalInstant) {
            throw new Error('Outbound flight times are missing. Please search again.');
        }

        if (
            this.isRoundTrip &&
            (!returnFlight?.departureInstant || !returnFlight?.arrivalInstant)
        ) {
            throw new Error('Return flight times are missing. Please select another flight.');
        }

        const passengers = this.bookingPassengers.map(passenger => {
            const age = this.getAgeInYears(passenger.dateOfBirth);

            return {
                firstName: String(passenger.firstName || '').trim(),
                lastName: String(passenger.lastName || '').trim(),
                email: String(passenger.email || '').trim(),
                phone: String(passenger.phone || '').trim(),
                gender: String(passenger.gender || '').trim(),
                dateOfBirth: passenger.dateOfBirth,
                passengerType: typeForAge(age)
            };
        });

        const bookingId = await createBooking({
            airlineName: flight.airlineName,
            flightNumber: flight.flightNumber,
            flightId: flight.providerFlightId || flight.id,
            departureCity: this.departureId,
            destinationCity: this.arrivalId,
            departureAirport: flight.departureAirport,
            arrivalAirport: flight.arrivalAirport,
            departureDateTime: flight.departureInstant,
            arrivalDateTime: flight.arrivalInstant,
            cabinClass: this.cabinClass,
            price: flight.rawPrice,
            currencyCode: this.currencyCode,
            tripType: this.tripType,

            returnAirlineName: returnFlight ? returnFlight.airlineName : null,
            returnFlightNumber: returnFlight ? returnFlight.flightNumber : null,
            returnDepartureAirport: returnFlight ? returnFlight.departureAirport : null,
            returnArrivalAirport: returnFlight ? returnFlight.arrivalAirport : null,
            returnDepartureDateTime: returnFlight ? returnFlight.departureInstant : null,
            returnArrivalDateTime: returnFlight ? returnFlight.arrivalInstant : null,
            returnDuration: returnFlight ? returnFlight.duration : null,
            returnStops: returnFlight ? returnFlight.stops : null,
            returnPrice: returnFlight ? returnFlight.rawPrice : null,
            returnCurrencyCode: returnFlight ? this.currencyCode : null,
            passengers
        });

        // Save the booking information for the next step.
        // No Razorpay order is created until the user clicks Proceed to Payment.
        this.pendingPaymentData = {
            bookingId,
            paymentRecordId: null,
            flight,
            returnFlight,
            passengers
        };

        this.step = STEP_PAYMENT;
        this.scrollTo('.page-top');

        this.showToast(
            'Booking saved',
            'Review your flight and fare before proceeding to payment.',
            'success'
        );
    } catch (error) {
        this.showToast(
            'Booking failed',
            error?.body?.message || error?.message || 'Unable to save booking.',
            'error'
        );
    } finally {
        this.isBooking = false;
    }
}

handleBackToPassengers() {
    this.step = STEP_PASSENGERS;
    this.scrollTo('.page-top');
}

    // ==========================================
    // RAZORPAY (popup Visualforce bridge)
    // ==========================================
    // Razorpay Checkout cannot run inside LWS / an iframe, so the payment
    // happens in a top-level popup (RazorpayCheckoutPage). This component
    // polls the server for the result, so it never depends on cross-window
    // messaging.

    disconnectedCallback() {
        this.stopWaiting();
    }

    get payButtonLabel() {
        if (this.isAwaitingPayment) {
            return 'Waiting for payment…';
        }
        if (this.isBooking) {
            return 'Opening secure checkout…';
        }
        return (this.paymentAttempted ? '🔒 Retry payment ' : '🔒 Pay ') +
            this.totalFareLabel;
    }

    get isPayDisabled() {
        return this.isBooking || this.isAwaitingPayment;
    }

    stopWaiting() {
        if (this.paymentTimer) {
            clearInterval(this.paymentTimer);
            this.paymentTimer = null;
        }
        this.cancelWaiting = null;
        this.isAwaitingPayment = false;
    }

    handleReopenPaymentWindow() {
        try {
            if (this.paymentPopup && !this.paymentPopup.closed) {
                this.paymentPopup.focus();
            }
        } catch (e) {
            // ignore
        }
    }

    handleStopWaiting() {
        if (this.cancelWaiting) {
            this.cancelWaiting('closed');
        }
    }

    openPaymentPopup() {
        let popup = null;
        try {
            popup = window.open(
                '',
                'skytravel_razorpay',
                'width=480,height=760,menubar=no,toolbar=no,location=yes'
            );
        } catch (e) {
            popup = null;
        }
        if (popup) {
            try {
                popup.document.write(
                    '<title>SkyTravel</title><body style="font-family:sans-serif;' +
                    'text-align:center;padding-top:30vh;color:#5b4b70">' +
                    'Opening secure checkout…</body>'
                );
            } catch (e) {
                // some browsers/LWS builds block this; harmless
            }
        }
        return popup;
    }

    // Resolves with 'paid' | 'closed' | 'timeout'
    waitForPayment(popup, paymentRecordId) {
        return new Promise(resolve => {
            const startedAt = Date.now();
            let checking = false;
            let settled = false;

            const finish = result => {
                if (settled) {
                    return;
                }
                settled = true;
                this.stopWaiting();
                resolve(result);
            };
            this.cancelWaiting = finish;

            const popupClosed = () => {
                try {
                    return !popup || popup.closed;
                } catch (e) {
                    return false;
                }
            };

            const tick = async () => {
                if (checking || settled) {
                    return;
                }
                checking = true;
                try {
                    const status = await getPaymentStatus({ paymentRecordId });
                    if (
                        status?.paymentStatus === 'Paid' ||
                        status?.bookingStatus === 'Confirmed'
                    ) {
                        try { popup?.close(); } catch (e) { /* ignore */ }
                        finish('paid');
                        return;
                    }
                } catch (e) {
                    // transient network error: keep polling
                }
                checking = false;

                if (popupClosed()) {
                    // one last check happened above; the popup is gone
                    finish('closed');
                } else if (Date.now() - startedAt > 15 * 60 * 1000) {
                    finish('timeout');
                }
            };

            this.isAwaitingPayment = true;
            this.paymentTimer = setInterval(tick, 2000);
        });
    }

    // Opens the popup synchronously (so it is not blocked), creates / reuses
    // the Razorpay order and waits for the outcome.
    // Returns 'paid' | 'closed' | 'timeout' | 'blocked' | 'error'
    async runCheckout(bookingId, prefill) {
        const popup = this.openPaymentPopup();

        if (!popup) {
            this.showToast(
                'Pop-up blocked',
                'Please allow pop-ups for this site and click Pay again.',
                'warning'
            );
            return 'blocked';
        }

        this.paymentPopup = popup;

        try {
            const orderData = await createOrder({ bookingId });

            if (this.pendingPaymentData) {
                this.pendingPaymentData = {
                    ...this.pendingPaymentData,
                    paymentRecordId: orderData.paymentRecordId
                };
            }

            const query = new URLSearchParams({
                key: orderData.keyId,
                order: orderData.orderId,
                amount: String(orderData.amount),
                currency: orderData.currency,
                payment: orderData.paymentRecordId,
                name: prefill?.name || '',
                email: prefill?.email || '',
                contact: prefill?.contact || '',
                origin: window.location.origin
            });

            popup.location.href = window.location.origin + '/apex/RazorpayCheckoutPage?' + query.toString();

            this.paymentAttempted = true;
            return await this.waitForPayment(popup, orderData.paymentRecordId);
        } catch (error) {
            try { popup.close(); } catch (e) { /* ignore */ }
            this.stopWaiting();
            this.showToast(
                'Unable to start payment',
                error?.body?.message ||
                    error?.message ||
                    'Could not start Razorpay Checkout.',
                'error'
            );
            return 'error';
        }
    }

    async handleProceedToPayment() {
        if (this.isPayDisabled) {
            return;
        }

        const pending = this.pendingPaymentData;

        if (!pending?.bookingId) {
            this.showToast(
                'Booking unavailable',
                'Please complete the passenger details again.',
                'error'
            );
            return;
        }

        this.isBooking = true;
        let result;

        try {
            const first = pending.passengers?.[0] || {};
            result = await this.runCheckout(pending.bookingId, {
                name: [first.firstName || '', first.lastName || ''].join(' ').trim(),
                email: first.email || '',
                contact: first.phone || ''
            });
        } finally {
            this.isBooking = false;
        }

        if (result === 'paid') {
            await this.completeRazorpayPayment(null);
        } else if (result === 'closed' || result === 'timeout') {
            this.showToast(
                'Payment not completed',
                'Your booking is saved as Pending. Click Retry payment, or finish it later from My Bookings.',
                'warning'
            );
        }
    }

    // "Complete payment" button on a Pending booking in My Bookings
    async handleCompletePayment(event) {
        if (this.isAwaitingPayment) {
            return;
        }

        const bookingId = event.detail.bookingId;
        const result = await this.runCheckout(bookingId, {});

        if (result === 'paid') {
            await this.handleViewTicket({ detail: { bookingId } });
            await this.loadBookings();
            this.showToast(
                'Payment successful',
                'Your booking is confirmed.',
                'success'
            );
        } else if (result === 'closed' || result === 'timeout') {
            this.showToast(
                'Payment not completed',
                'The booking is still Pending. You can try again any time.',
                'warning'
            );
            await this.loadBookings();
        }
    }

    // ==========================================
    // E-TICKET
    // ==========================================

    handleCloseTicket() {
        this.ticketDetails = {};
        this.selectedFlight = null;
        this.selectedReturnFlight = null;
        this.bookingPassengers = [];
        this.step = STEP_SEARCH;
        this.scrollTo('.page-top');
        
    }

    // ==========================================
    // MY BOOKINGS
    // ==========================================

    async handleOpenMyBookings() {
        this.step = STEP_BOOKINGS;
        this.scrollTo('.page-top');
        await this.loadBookings();
    }


async loadBookings() {
    this.isLoadingBookings = true;
    this.bookingsError = '';

    try {
        const records = await getMyBookings();

        this.bookings = (records || []).map(booking => {
            const status = booking.Booking_Status__c || 'Pending';
            const isCancelled = status === 'Cancelled';
            const isRoundTrip = booking.Trip_Type__c === 'Round Trip';

            const departureMillis = booking.Departure_Date_Time__c
                ? new Date(booking.Departure_Date_Time__c).getTime()
                : 0;

            // Apex already stores the total fare for all
            // chargeable passengers in these fields.
            // Do NOT multiply by the passenger count again.
            const outboundTotal = Number(booking.Price__c || 0);

            const returnTotal = isRoundTrip
                ? Number(booking.Return_Price__c || 0)
                : 0;

            const total = outboundTotal + returnTotal;

            return {
                ...booking,
                isCancelled,
                isRoundTrip,
                isCancellationDisabled:
                    isCancelled ||
                    !departureMillis ||
                    departureMillis <= Date.now(),

                refundTotal: (booking.Refunds__r || [])
                    .filter(r => r.Refund_Status__c !== 'Failed')
                    .reduce((sum, r) => sum + Number(r.Amount__c || 0), 0),
                refundFailed: (booking.Refunds__r || [])
                    .some(r => r.Refund_Status__c === 'Failed'),
                statusLabel: status,
                statusClass: 'status-pill ' + status.toLowerCase(),

                departureLabel: this.formatDateTime(
                    booking.Departure_Date_Time__c
                ),

                arrivalLabel: this.formatDateTime(
                    booking.Arrival_Date_Time__c
                ),

                returnDepartureLabel: this.formatDateTime(
                    booking.Return_Departure_Time__c
                ),

                returnArrivalLabel: this.formatDateTime(
                    booking.Return_Arrival_Time__c
                ),

                totalLabel: this.formatMoney(
                    total,
                    booking.Currency_Code__c
                )
            };
        }).map(b => {
            const hasRefund = b.refundTotal > 0;
            return {
                ...b,
                hasRefund,
                refundLabel: hasRefund
                    ? this.formatMoney(b.refundTotal, 'INR')
                    : '',
                refundNote: b.refundFailed
                    ? 'A refund could not be sent automatically and is being processed manually.'
                    : 'Refunds reach the original payment method in 5-7 working days.'
            };
        });
    } catch (error) {
        this.bookingsError =
            error?.body?.message ||
            error?.message ||
            'Unable to load your bookings.';
    } finally {
        this.isLoadingBookings = false;
    }
}


    handleRefreshBookings() {
        this.loadBookings();
    }

    async handleCancelBooking(event) {
        const bookingId = event.detail.bookingId;

        try {
            const result = await cancelPassenger({
                bookingId,
                passengerId: event.detail.passengerId
            });
            this.showCancellationToast('Passenger cancelled', result);
            await this.loadBookings();
        } catch (error) {
            this.showToast(
                'Cancellation failed',
                error?.body?.message || error?.message || 'Unable to cancel booking.',
                'error'
            );
        }
    }

    async handleCancelEntireBooking(event) {
        const bookingId = event.detail.bookingId;

        try {
            const result = await requestCancellation({ bookingId });
            this.showCancellationToast('Booking cancelled', result);
            await this.loadBookings();
        } catch (error) {
            this.showToast(
                'Cancellation failed',
                error?.body?.message || error?.message || 'Unable to cancel booking.',
                'error'
            );
        }
    }

    showCancellationToast(title, result) {
        const failed = result?.status === 'Failed';
        this.showToast(
            title,
            result?.message || 'The cancellation was saved.',
            failed ? 'warning' : 'success'
        );
    }


async handleViewTicket(event) {
    const bookingId = event.detail.bookingId;

    try {
        const response = await getBookingDetails({ bookingId });
        const booking = response.booking;

        // Remove cancelled passengers before building the ticket.
        const activePassengers = (response.passengers || []).filter(
            passenger => passenger.Passenger_Status__c !== 'Cancelled'
        );

        const passengers = activePassengers.map((passenger, index) => ({
            number: index + 1,
            firstName: passenger.First_Name__c || '',
            lastName: passenger.Last_Name__c || '',
            email: passenger.Email__c || '',
            phone: passenger.Phone__c || '',
            gender: passenger.Gender__c || '',
            passengerType: passenger.Passenger_Type__c || 'Adult',
            dateOfBirth: passenger.Date_of_Birth__c || ''
        }));

        const isRoundTrip = booking.Trip_Type__c === 'Round Trip';

        this.ticketDetails = {
            bookingId: booking.Id,
            bookingReference: booking.Name,
            bookingStatus: booking.Booking_Status__c,
            tripType: booking.Trip_Type__c || 'One Way',

            airlineName: booking.Airline_Name__c,
            flightNumber: booking.Flight_Number__c,
            departureCity: booking.Departure_City__c,
            destinationCity: booking.Destination_City__c,
            departureAirport: booking.Departure_Airport__c,
            arrivalAirport: booking.Arrival_Airport__c,
            departureDateTime: this.formatDateTime(
                booking.Departure_Date_Time__c
            ),
            arrivalDateTime: this.formatDateTime(
                booking.Arrival_Date_Time__c
            ),

            returnAirlineName: booking.Return_Airline_Name__c,
            returnFlightNumber: booking.Return_Flight_Number__c,
            returnDepartureAirport: booking.Return_Departure_Airport__c,
            returnArrivalAirport: booking.Return_Arrival_Airport__c,
            returnDepartureDateTime: this.formatDateTime(
                booking.Return_Departure_Time__c
            ),
            returnArrivalDateTime: this.formatDateTime(
                booking.Return_Arrival_Time__c
            ),
            returnDuration: booking.Return_Duration__c,
            returnStops: booking.Return_Stops__c,

            cabinClass: booking.Cabin_Class__c,
            price: booking.Price__c,
            returnPrice: booking.Return_Price__c,

            // These fields already contain the saved booking totals.
            // Do not multiply them by the number of passengers again.
            totalPrice:
                Number(booking.Price__c || 0) +
                (isRoundTrip
                    ? Number(booking.Return_Price__c || 0)
                    : 0),

            currencyCode: booking.Currency_Code__c,

            // Only active passengers appear on the ticket.
            passengers
        };

        this.step = STEP_TICKET;
        this.scrollTo('.page-top');

    } catch (error) {
        this.showToast(
            'Unable to open ticket',
            error?.body?.message ||
                error?.message ||
                'Could not load booking details.',
            'error'
        );
    }
}


    // ==========================================
    // HELPERS
    // ==========================================

    formatMoney(amount, currency) {
        if (amount === null || amount === undefined || isNaN(Number(amount))) {
            return '—';
        }
        const code = currency || this.currencyCode || 'INR';
        const symbol = CURRENCY_SYMBOLS[code] || code + ' ';
        return symbol + Number(amount).toLocaleString('en-IN');
    }

    formatDateTime(value) {
        if (!value) {
            return '';
        }
        return new Date(value).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Kolkata'
        });
    }

    // 'YYYY-MM-DD' -> 'Thu, 10 Dec'
    formatDateLabel(value) {
        if (!value) {
            return '';
        }
        const [year, month, day] = String(value).substring(0, 10).split('-').map(Number);
        if (!year || !month || !day) {
            return '';
        }
        return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
            weekday: 'short',
            day: 'numeric',
            month: 'short'
        });
    }

    dayDifference(fromDate, toDate) {
        const [fy, fm, fd] = String(fromDate).split('-').map(Number);
        const [ty, tm, td] = String(toDate).split('-').map(Number);
        if (!fy || !ty) {
            return 0;
        }
        return Math.round(
            (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000
        );
    }

    // "Indira Gandhi Intl (DEL) — New Delhi"  ->  "New Delhi"
    cityFromLabel(label) {
        const text = String(label || '');
        return text.includes('—') ? text.split('—')[1].trim() : text;
    }

    showToast(title, message, variant) {
        this.dispatchEvent(new ShowToastEvent({ title, message, variant }));
    }

async completeRazorpayPayment(response) {
    const pending = this.pendingPaymentData;

    if (!pending) {
        this.showToast(
            'Payment details unavailable',
            'Please check My Bookings before retrying.',
            'error'
        );
        return;
    }

    this.isBooking = true;

    try {
        // The popup already verified the payment server-side;
        // verify here only when a raw Razorpay response is supplied.
        let verificationMessage = '';
        if (response) {
            verificationMessage = await verifyPayment({
                paymentRecordId: pending.paymentRecordId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpayOrderId: response.razorpay_order_id
            });
        }

        const saved = await getBookingDetails({
            bookingId: pending.bookingId
        });

        const booking = saved.booking;

        if (booking.Booking_Status__c !== 'Confirmed') {
            this.showToast(
                'Payment verification pending',
                verificationMessage ||
                    'Please check My Bookings.',
                'warning'
            );
            return;
        }

        const flight = pending.flight;
        const returnFlight = pending.returnFlight;
        const passengers = pending.passengers;
        const isRoundTrip = Boolean(returnFlight);

        this.ticketDetails = {
            bookingId: booking.Id,
            bookingReference: booking.Name,
            bookingStatus: booking.Booking_Status__c,
            tripType: booking.Trip_Type__c || this.tripType,

            airlineName: flight.airlineName,
            airlineLogo: flight.airlineLogo,
            flightNumber: flight.flightNumber,
            departureCity: booking.Departure_City__c,
            destinationCity: booking.Destination_City__c,
            departureCityName: this.cityFromLabel(
                this.departureSearchText
            ),
            destinationCityName: this.cityFromLabel(
                this.arrivalSearchText
            ),
            departureAirport: flight.departureAirport,
            arrivalAirport: flight.arrivalAirport,
            departureDateTime: this.formatDateTime(
                flight.departureInstant
            ),
            arrivalDateTime: this.formatDateTime(
                flight.arrivalInstant
            ),
            duration: flight.duration,
            stops: flight.stops,

            returnAirlineName: returnFlight?.airlineName || null,
            returnAirlineLogo: returnFlight?.airlineLogo || null,
            returnFlightNumber: returnFlight?.flightNumber || null,
            returnDepartureAirport:
                returnFlight?.departureAirport || null,
            returnArrivalAirport:
                returnFlight?.arrivalAirport || null,
            returnDepartureDateTime: returnFlight
                ? this.formatDateTime(returnFlight.departureInstant)
                : null,
            returnArrivalDateTime: returnFlight
                ? this.formatDateTime(returnFlight.arrivalInstant)
                : null,
            returnDuration: returnFlight?.duration || null,
            returnStops: returnFlight?.stops || null,

            cabinClass: booking.Cabin_Class__c,
            price: booking.Price__c,
            returnPrice: booking.Return_Price__c,

            totalPrice:
                Number(booking.Price__c || 0) +
                (isRoundTrip
                    ? Number(booking.Return_Price__c || 0)
                    : 0),

            currencyCode: booking.Currency_Code__c,

            passengers: passengers.map((passenger, index) => ({
                ...passenger,
                number: index + 1
            }))
        };

        this.pendingPaymentData = null;
        this.step = STEP_TICKET;
        this.scrollTo('.page-top');

        this.showToast(
            'Payment successful',
            'Payment verified and booking ' +
                booking.Name +
                ' confirmed.',
            'success'
        );

        await this.loadBookings();

    } catch (error) {
        this.showToast(
            'Verification failed',
            error?.body?.message ||
                error?.message ||
                'Payment could not be verified. Check My Bookings before retrying.',
            'error'
        );
    } finally {
        this.isBooking = false;
    }
}

}