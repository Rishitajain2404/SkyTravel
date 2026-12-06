import { LightningElement } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';

import searchFlights from '@salesforce/apex/FlightSearchController.searchFlights';
import searchReturnFlights from '@salesforce/apex/FlightSearchController.searchReturnFlights';
import saveSearchHistory from '@salesforce/apex/FlightSearchController.saveSearchHistory';

import createBooking from '@salesforce/apex/FlightBookingController.createBooking';
import getMyBookings from '@salesforce/apex/FlightBookingController.getMyBookings';
import requestCancellation from '@salesforce/apex/FlightBookingController.requestCancellation';
import getBookingDetails from '@salesforce/apex/FlightBookingController.getBookingDetails';

// ==========================================
// The whole journey is ONE "step" at a time.
// This replaces the old pile of show/hide booleans,
// which is what caused the blank / half-hidden screens.
// ==========================================
const STEP_SEARCH = 'search';
const STEP_RETURN = 'return';
const STEP_PASSENGERS = 'passengers';
const STEP_TICKET = 'ticket';
const STEP_BOOKINGS = 'bookings';

const CURRENCY_SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };

export default class FlightSearch extends LightningElement {

    step = STEP_SEARCH;

    // Loading flags
    isLoading = false;
    isReturnLoading = false;
    isBooking = false;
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
        const total = this.adults + this.children;
        return total + (total === 1 ? ' traveller' : ' travellers');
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
                [STEP_TICKET, 'E-ticket']
            ]
            : [
                [STEP_SEARCH, 'Flight'],
                [STEP_PASSENGERS, 'Travellers'],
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

        const total =
            Number(outbound.rawPrice || 0) +
            Number(returnFlight ? returnFlight.rawPrice || 0 : 0);

        return {
            isRoundTrip: Boolean(returnFlight),
            outbound,
            returnFlight,
            travellerLabel: this.travellerLabel,
            cabinClass: this.cabinClass,
            totalLabel: this.formatMoney(total, this.currencyCode)
        };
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
                    gender: ''
                });
                passengerNumber++;
            }
        };

        addPassengers(this.adults, 'Adult');
        addPassengers(this.children, 'Child');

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

    async handleConfirmBooking() {
        if (this.isBooking) {
            return; // prevents double-click double booking
        }

        if (!this.selectedFlight) {
            this.showToast('No flight selected', 'Please select a flight.', 'warning');
            return;
        }

        if (this.isRoundTrip && !this.selectedReturnFlight) {
            this.showToast('Return flight not selected', 'Please select your return flight.', 'warning');
            return;
        }

        const incompletePassenger = this.bookingPassengers.some(
            passenger =>
                !String(passenger.firstName || '').trim() ||
                !String(passenger.lastName || '').trim() ||
                !String(passenger.email || '').trim() ||
                !String(passenger.phone || '').trim() ||
                !String(passenger.gender || '').trim()
        );

        if (!this.bookingPassengers.length || incompletePassenger) {
            this.showToast(
                'Missing passenger details',
                'Please complete all passenger details, including gender.',
                'warning'
            );
            return;
        }

        this.isBooking = true;

        try {
            const flight = this.selectedFlight;
            const returnFlight = this.isRoundTrip ? this.selectedReturnFlight : null;

            if (!flight.departureInstant || !flight.arrivalInstant) {
                throw new Error('Outbound flight date and time are missing. Please search again.');
            }

            if (
                this.isRoundTrip &&
                (!returnFlight?.departureInstant || !returnFlight?.arrivalInstant)
            ) {
                throw new Error('Return flight date and time are missing. Please select another return flight.');
            }

            const passengers = this.bookingPassengers.map(passenger => ({
                firstName: String(passenger.firstName || '').trim(),
                lastName: String(passenger.lastName || '').trim(),
                email: String(passenger.email || '').trim(),
                phone: String(passenger.phone || '').trim(),
                passengerType: passenger.passengerType || 'Adult',
                gender: String(passenger.gender || '').trim()
            }));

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

            // Try to show the friendly booking number (BK-0001) instead of the record Id
            let bookingReference = bookingId;
            try {
                const saved = await getBookingDetails({ bookingId });
                bookingReference = saved?.booking?.Name || bookingId;
            } catch (lookupError) {
                // not critical - keep the Id
            }

            this.ticketDetails = {
                bookingId,
                bookingReference,
                bookingStatus: 'Confirmed',
                tripType: this.tripType,

                airlineName: flight.airlineName,
                airlineLogo: flight.airlineLogo,
                flightNumber: flight.flightNumber,
                departureCity: this.departureId,
                destinationCity: this.arrivalId,
                departureCityName: this.cityFromLabel(this.departureSearchText),
                destinationCityName: this.cityFromLabel(this.arrivalSearchText),
                departureAirport: flight.departureAirport,
                arrivalAirport: flight.arrivalAirport,
                departureDateTime: this.formatDateTime(flight.departureInstant),
                arrivalDateTime: this.formatDateTime(flight.arrivalInstant),
                duration: flight.duration,
                stops: flight.stops,

                returnAirlineName: returnFlight ? returnFlight.airlineName : null,
                returnAirlineLogo: returnFlight ? returnFlight.airlineLogo : null,
                returnFlightNumber: returnFlight ? returnFlight.flightNumber : null,
                returnDepartureAirport: returnFlight ? returnFlight.departureAirport : null,
                returnArrivalAirport: returnFlight ? returnFlight.arrivalAirport : null,
                returnDepartureDateTime: returnFlight ? this.formatDateTime(returnFlight.departureInstant) : null,
                returnArrivalDateTime: returnFlight ? this.formatDateTime(returnFlight.arrivalInstant) : null,
                returnDuration: returnFlight ? returnFlight.duration : null,
                returnStops: returnFlight ? returnFlight.stops : null,

                cabinClass: this.cabinClass,
                price: flight.rawPrice,
                returnPrice: returnFlight ? returnFlight.rawPrice : null,
                totalPrice:
                    Number(flight.rawPrice || 0) +
                    Number(returnFlight ? returnFlight.rawPrice || 0 : 0),
                currencyCode: this.currencyCode,

                passengers: passengers.map((passenger, index) => ({
                    ...passenger,
                    number: index + 1
                }))
            };

            this.step = STEP_TICKET;
            this.scrollTo('.page-top');

            this.showToast(
                'Booking confirmed',
                'Your booking ' + bookingReference + ' has been saved.',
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

                const total =
                    Number(booking.Price__c || 0) +
                    (isRoundTrip ? Number(booking.Return_Price__c || 0) : 0);

                return {
                    ...booking,
                    isCancelled,
                    isRoundTrip,
                    isCancellationDisabled:
                        isCancelled || !departureMillis || departureMillis <= Date.now(),
                    statusLabel: status,
                    statusClass: 'status-pill ' + status.toLowerCase(),
                    departureLabel: this.formatDateTime(booking.Departure_Date_Time__c),
                    arrivalLabel: this.formatDateTime(booking.Arrival_Date_Time__c),
                    returnDepartureLabel: this.formatDateTime(booking.Return_Departure_Time__c),
                    returnArrivalLabel: this.formatDateTime(booking.Return_Arrival_Time__c),
                    totalLabel: this.formatMoney(total, booking.Currency_Code__c)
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
            await requestCancellation({ bookingId });
            this.showToast('Booking cancelled', 'Your booking has been cancelled.', 'success');
            await this.loadBookings();
        } catch (error) {
            this.showToast(
                'Cancellation failed',
                error?.body?.message || error?.message || 'Unable to cancel booking.',
                'error'
            );
        }
    }

    async handleViewTicket(event) {
        const bookingId = event.detail.bookingId;

        try {
            const response = await getBookingDetails({ bookingId });
            const booking = response.booking;

            const passengers = (response.passengers || []).map((passenger, index) => ({
                number: index + 1,
                firstName: passenger.First_Name__c || '',
                lastName: passenger.Last_Name__c || '',
                email: passenger.Email__c || '',
                phone: passenger.Phone__c || '',
                gender: passenger.Gender__c || '',
                passengerType: passenger.Passenger_Type__c || 'Adult'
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
                departureDateTime: this.formatDateTime(booking.Departure_Date_Time__c),
                arrivalDateTime: this.formatDateTime(booking.Arrival_Date_Time__c),

                returnAirlineName: booking.Return_Airline_Name__c,
                returnFlightNumber: booking.Return_Flight_Number__c,
                returnDepartureAirport: booking.Return_Departure_Airport__c,
                returnArrivalAirport: booking.Return_Arrival_Airport__c,
                returnDepartureDateTime: this.formatDateTime(booking.Return_Departure_Time__c),
                returnArrivalDateTime: this.formatDateTime(booking.Return_Arrival_Time__c),
                returnDuration: booking.Return_Duration__c,
                returnStops: booking.Return_Stops__c,

                cabinClass: booking.Cabin_Class__c,
                price: booking.Price__c,
                returnPrice: booking.Return_Price__c,
                totalPrice:
                    Number(booking.Price__c || 0) +
                    (isRoundTrip ? Number(booking.Return_Price__c || 0) : 0),
                currencyCode: booking.Currency_Code__c,

                passengers
            };

            this.step = STEP_TICKET;
            this.scrollTo('.page-top');

        } catch (error) {
            this.showToast(
                'Unable to open ticket',
                error?.body?.message || error?.message || 'Could not load booking details.',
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
}
