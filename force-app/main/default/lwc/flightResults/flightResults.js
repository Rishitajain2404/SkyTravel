import { LightningElement, api } from 'lwc';

const SORT_OPTIONS = [
    { value: 'price', label: 'Cheapest' },
    { value: 'duration', label: 'Fastest' },
    { value: 'departure', label: 'Earliest' }
];

export default class FlightResults extends LightningElement {

    @api flights = [];
    @api isLoading = false;
    @api hasSearched = false;
    @api errorMessage = '';

    @api heading = 'Available flights';
    @api subheading = '';
    @api buttonLabel = 'Book now';

    sortBy = 'price';
    nonStopOnly = false;
    expandedFlightId = null;

    // ==========================================
    // VISIBILITY
    // ==========================================

    get hasFlights() {
        return Array.isArray(this.flights) && this.flights.length > 0;
    }

    // Render nothing at all until a search has started
    get showComponent() {
        return (
            this.isLoading ||
            this.hasSearched ||
            Boolean(this.errorMessage) ||
            this.hasFlights
        );
    }

    get showToolbar() {
        return this.hasFlights && !this.isLoading;
    }

    get showList() {
        return this.hasFlights && !this.isLoading && this.displayFlights.length > 0;
    }

    get showNoMatches() {
        return this.hasFlights && !this.isLoading && this.displayFlights.length === 0;
    }

    get showError() {
        return !this.isLoading && Boolean(this.errorMessage);
    }

    get showEmptyState() {
        return (
            this.hasSearched &&
            !this.isLoading &&
            !this.errorMessage &&
            !this.hasFlights
        );
    }

    get resultLabel() {
        const count = this.displayFlights.length;
        return count + (count === 1 ? ' flight' : ' flights');
    }

    get skeletons() {
        return [{ id: 1 }, { id: 2 }, { id: 3 }];
    }

    // ==========================================
    // SORT + FILTER
    // ==========================================

    get sortOptions() {
        return SORT_OPTIONS.map(option => ({
            ...option,
            className:
                option.value === this.sortBy
                    ? 'chip chip-active'
                    : 'chip'
        }));
    }

    get nonStopClass() {
        return this.nonStopOnly ? 'chip chip-active' : 'chip';
    }

    handleSort(event) {
        this.sortBy = event.currentTarget.dataset.value;
    }

    handleToggleNonStop() {
        this.nonStopOnly = !this.nonStopOnly;
    }

    durationMinutes(text) {
        const match = /(\d+)\s*h(?:\s*(\d+)\s*m)?/i.exec(String(text || ''));
        if (!match) {
            return Number.MAX_SAFE_INTEGER;
        }
        return Number(match[1]) * 60 + Number(match[2] || 0);
    }

    get displayFlights() {
        const all = Array.isArray(this.flights) ? this.flights : [];

        const prices = all.map(flight => Number(flight.rawPrice)).filter(n => !isNaN(n));
        const minPrice = prices.length ? Math.min(...prices) : null;
        const minDuration = all.length
            ? Math.min(...all.map(flight => this.durationMinutes(flight.duration)))
            : null;

        const filtered = all.filter(
            flight => !this.nonStopOnly || Number(flight.stops || 0) === 0
        );

        const sorted = [...filtered].sort((a, b) => {
            if (this.sortBy === 'duration') {
                return this.durationMinutes(a.duration) - this.durationMinutes(b.duration);
            }
            if (this.sortBy === 'departure') {
                return String(a.departureDateTime || '').localeCompare(
                    String(b.departureDateTime || '')
                );
            }
            return Number(a.rawPrice) - Number(b.rawPrice);
        });

        return sorted.map(flight => {
            const stops = Number(flight.stops || 0);

            const flightNumber = String(flight.flightNumber || '');
            const airlineCodeMatch = flightNumber.match(/^([A-Z0-9]{2})/i);
            const airlineCode = airlineCodeMatch ? airlineCodeMatch[1].toUpperCase() : '';

            return {
                ...flight,
                airlineCode,
                // Google Flights' public airline-logo image path is used when
                // the provider does not return a usable logo URL.
                airlineLogo: flight.airlineLogo || (
                    airlineCode
                        ? `https://www.gstatic.com/flights/airline_logos/70px/${airlineCode}.png`
                        : ''
                ),
                isExpanded: String(flight.id) === String(this.expandedFlightId),
                detailsButtonLabel:
                    String(flight.id) === String(this.expandedFlightId)
                        ? 'Hide details'
                        : 'Details',
                stopsLabel:
                    stops === 0
                        ? 'Non-stop'
                        : stops + (stops === 1 ? ' stop' : ' stops'),
                stopsClass: stops === 0 ? 'stops-pill nonstop' : 'stops-pill',
                isCheapest: minPrice !== null && Number(flight.rawPrice) === minPrice,
                isFastest:
                    minDuration !== null &&
                    this.durationMinutes(flight.duration) === minDuration
            };
        });
    }

    // ==========================================
    // SELECT
    // ==========================================

    handleSelect(event) {
        const flightId = event.currentTarget.dataset.flightId;

        // Plain (non-bubbling) event: only the parent that placed this
        // component can hear it, so outbound and return lists never clash.
        this.dispatchEvent(
            new CustomEvent('flightselect', {
                detail: { flightId }
            })
        );
    }

    handleToggleDetails(event) {
        const flightId = event.currentTarget.dataset.flightId;
        this.expandedFlightId =
            String(this.expandedFlightId) === String(flightId)
                ? null
                : flightId;
    }

    handleLogoError(event) {
        const image = event.currentTarget;
        const airlineCode = image.dataset.airlineCode;

        // If the original provider URL fails, retry once with Google's
        // airline-logo endpoint. If that also fails, show the text fallback.
        if (!image.dataset.fallbackAttempted && airlineCode) {
            image.dataset.fallbackAttempted = 'true';
            image.src =
                `https://www.gstatic.com/flights/airline_logos/70px/${airlineCode}.png`;
            return;
        }

        image.style.display = 'none';
        const fallback = image.nextElementSibling;
        if (fallback) {
            fallback.style.display = 'inline-flex';
        }
    }
}
