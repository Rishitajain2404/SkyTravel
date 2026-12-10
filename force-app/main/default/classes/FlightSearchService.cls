
public with sharing class FlightSearchService {

    private static final String NAMED_CREDENTIAL =
        'callout:SearchApi_Test';

    private static final Integer IST_OFFSET_MINUTES = 330;

    // ==========================================
    // MAIN FLIGHT SEARCH
    // ==========================================

    public static List<FlightSearchResponse> searchFlights(
        FlightSearchRequest request
    ) {
        validateRequest(request);

        String departureCode = resolveAirportCode(
            request.departureId,
            'departure'
        );

        String arrivalCode = resolveAirportCode(
            request.arrivalId,
            'arrival'
        );

        if (departureCode == arrivalCode) {
            throw new AuraHandledException(
                'Departure and destination resolve to the same airport.'
            );
        }

        List<String> params = new List<String>{
            'engine=google_flights',
            'flight_type=one_way',
            'departure_id=' + encode(departureCode),
            'arrival_id=' + encode(arrivalCode),
            'outbound_date=' + encode(
                String.valueOf(request.outboundDate)
            ),
            'adults=' + String.valueOf(request.adults),
            'children=' + String.valueOf(request.children),
            'travel_class=' + encode(
                getTravelClass(request.cabinClass)
            ),
            'currency=' + encode(request.currencyCode),
            'hl=en',
            'gl=in'
        };

        HttpRequest httpRequest = new HttpRequest();

        httpRequest.setEndpoint(
            NAMED_CREDENTIAL +
            '/api/v1/search?' +
            String.join(params, '&')
        );

        httpRequest.setMethod('GET');
        httpRequest.setHeader('Accept', 'application/json');
        httpRequest.setTimeout(120000);

        Http http = new Http();
        HttpResponse httpResponse = http.send(httpRequest);

        if (httpResponse.getStatusCode() != 200) {

            System.debug(
                LoggingLevel.ERROR,
                'FLIGHT API ERROR: ' + httpResponse.getBody()
            );

            throw new AuraHandledException(
                'Flight search is currently unavailable. Please try again later.'
            );
        }

        Map<String, Object> payload =
            (Map<String, Object>) JSON.deserializeUntyped(
                httpResponse.getBody()
            );

        List<FlightSearchResponse> results =
            new List<FlightSearchResponse>();

        addFlightOptions(
            payload,
            'best_flights',
            results,
            request
        );

        addFlightOptions(
            payload,
            'other_flights',
            results,
            request
        );

        if (results.isEmpty()) {

            String apiError = getStringValue(
                payload,
                'error'
            );

            throw new AuraHandledException(
                String.isBlank(apiError)
                    ? 'No flights found for this search.'
                    : apiError
            );
        }

        return results;
    }


    // ==========================================
    // SEPARATE RETURN FLIGHT SEARCH
    // ==========================================

    public static List<FlightSearchResponse> searchReturnFlights(
        FlightSearchRequest request
    ) {

        if (request == null) {
            throw new AuraHandledException(
                'Search request is required.'
            );
        }

        if (request.tripType != 'Round Trip') {
            throw new AuraHandledException(
                'Return flight search is only available for Round Trip.'
            );
        }

        if (
            String.isBlank(request.departureId) ||
            String.isBlank(request.arrivalId)
        ) {
            throw new AuraHandledException(
                'Departure and destination are required.'
            );
        }

        if (
            request.outboundDate == null ||
            request.returnDate == null
        ) {
            throw new AuraHandledException(
                'Outbound and return dates are required.'
            );
        }

        if (request.returnDate <= request.outboundDate) {
            throw new AuraHandledException(
                'Return date must be after outbound date.'
            );
        }

        FlightSearchRequest returnRequest =
            new FlightSearchRequest();

        // Reverse route

        returnRequest.departureId = request.arrivalId;
        returnRequest.arrivalId = request.departureId;

        // Return date becomes outbound date

        returnRequest.outboundDate = request.returnDate;
        returnRequest.returnDate = null;

        // Separate one-way search

        returnRequest.tripType = 'One Way';

        returnRequest.adults = request.adults;
        returnRequest.children = request.children;
        returnRequest.infants = request.infants;
        returnRequest.cabinClass = request.cabinClass;
        returnRequest.currencyCode = request.currencyCode;

      System.debug(LoggingLevel.ERROR,
    'RETURN REQUEST: ' + JSON.serialize(returnRequest));

List<FlightSearchResponse> returnResults =
    searchFlights(returnRequest);

System.debug(LoggingLevel.ERROR,
    'RETURN FLIGHT COUNT: ' + returnResults.size());

System.debug(LoggingLevel.ERROR,
    'RETURN FLIGHT RESULTS: ' + JSON.serialize(returnResults));

return returnResults;
    }


    // ==========================================
    // FLIGHT LEG DATA
    // ==========================================

    private class FlightLegData {

        String airlineName;
        String airlineLogo;
        String flightNumber;

        String departureAirport;
        String arrivalAirport;

        String departureTime;
        String arrivalTime;

        String departureDateTime;
        String arrivalDateTime;

        Datetime departureInstant;
        Datetime arrivalInstant;

        String duration;
        Integer stops;
    }


    // ==========================================
    // PARSE ONE FLIGHT LEG
    // ==========================================

    private static FlightLegData parseFlightLeg(
        List<Object> segments
    ) {

        if (segments == null || segments.isEmpty()) {
            return null;
        }

        Map<String, Object> first =
            (Map<String, Object>) segments[0];

        Map<String, Object> last =
            (Map<String, Object>) segments[segments.size() - 1];

        Map<String, Object> departure =
            (Map<String, Object>) first.get('departure_airport');

        Map<String, Object> arrival =
            (Map<String, Object>) last.get('arrival_airport');

        if (departure == null || arrival == null) {
            return null;
        }

        FlightLegData leg = new FlightLegData();

        List<String> airlines = new List<String>();
        List<String> flightNumbers = new List<String>();

        Integer totalDuration = 0;

        for (Object segmentObject : segments) {

            Map<String, Object> segment =
                (Map<String, Object>) segmentObject;

            String airline = getStringValue(
                segment,
                'airline'
            );

            String flightNumber = getStringValue(
                segment,
                'flight_number'
            );

            if (
                !String.isBlank(airline) &&
                !airlines.contains(airline)
            ) {
                airlines.add(airline);
            }

            if (!String.isBlank(flightNumber)) {
                flightNumbers.add(flightNumber);
            }

            Integer segmentDuration = getIntegerValue(
                segment.get('duration')
            );

            if (segmentDuration != null) {
                totalDuration += segmentDuration;
            }
        }

        leg.airlineLogo = getStringValue(
            first,
            'airline_logo'
        );

        leg.airlineName = String.join(airlines, ', ');
        leg.flightNumber = String.join(flightNumbers, ', ');

        leg.departureAirport = getStringValue(
            departure,
            'id'
        );

        leg.arrivalAirport = getStringValue(
            arrival,
            'id'
        );

        leg.departureTime = getStringValue(
            departure,
            'time'
        );

        leg.arrivalTime = getStringValue(
            arrival,
            'time'
        );

        String departureDate = getStringValue(
            departure,
            'date'
        );

        String arrivalDate = getStringValue(
            arrival,
            'date'
        );

        if (
            String.isBlank(departureDate) ||
            String.isBlank(arrivalDate) ||
            String.isBlank(leg.departureTime) ||
            String.isBlank(leg.arrivalTime)
        ) {
            return null;
        }

        leg.departureDateTime =
            departureDate + 'T' + leg.departureTime;

        leg.arrivalDateTime =
            arrivalDate + 'T' + leg.arrivalTime;

        leg.departureInstant = convertISTToDatetime(
            departureDate,
            leg.departureTime
        );

        leg.arrivalInstant = convertISTToDatetime(
            arrivalDate,
            leg.arrivalTime
        );

        if (
            leg.departureInstant == null ||
            leg.arrivalInstant == null
        ) {
            return null;
        }

        leg.stops = Math.max(
            0,
            segments.size() - 1
        );

        leg.duration =
            String.valueOf(totalDuration / 60) +
            'h ' +
            String.valueOf(Math.mod(totalDuration, 60)) +
            'm';

        return leg;
    }


    // ==========================================
    // PROCESS FLIGHT RESULTS
    // ==========================================

    private static void addFlightOptions(
        Map<String, Object> payload,
        String key,
        List<FlightSearchResponse> results,
        FlightSearchRequest request
    ) {

        List<Object> options =
            (List<Object>) payload.get(key);

        if (options == null) {
            return;
        }

        for (Object optionObject : options) {

            Map<String, Object> option =
                (Map<String, Object>) optionObject;

            List<Object> outboundSegments =
                (List<Object>) option.get('flights');

            FlightLegData outbound =
                parseFlightLeg(outboundSegments);

            if (outbound == null) {
                continue;
            }

            FlightSearchResponse flight =
                new FlightSearchResponse();

            flight.id =
                outbound.flightNumber +
                '-' +
                outbound.departureDateTime +
                '-' +
                outbound.departureAirport;

            flight.airlineName = outbound.airlineName;
            flight.airlineLogo = outbound.airlineLogo;
            flight.flightNumber = outbound.flightNumber;

            flight.departureAirport =
                outbound.departureAirport;

            flight.arrivalAirport =
                outbound.arrivalAirport;

            flight.departureTime =
                outbound.departureTime;

            flight.arrivalTime =
                outbound.arrivalTime;

            flight.departureDateTime =
                outbound.departureDateTime;

            flight.arrivalDateTime =
                outbound.arrivalDateTime;

            flight.departureInstant =
                outbound.departureInstant;

            flight.arrivalInstant =
                outbound.arrivalInstant;

            flight.duration = outbound.duration;
            flight.stops = outbound.stops;

            Object priceValue = option.get('price');

            if (priceValue != null) {
                flight.price = Decimal.valueOf(
                    String.valueOf(priceValue)
                );
            }

            flight.currencyCode = request.currencyCode;
            flight.tripType = request.tripType;

            results.add(flight);
        }
    }


    // ==========================================
    // AIRPORT AUTOCOMPLETE
    // ==========================================

    public static List<AirportSuggestion> searchAirportSuggestions(
        String searchText,
        String searchType
    ) {

        List<AirportSuggestion> suggestions =
            new List<AirportSuggestion>();

        if (
            String.isBlank(searchText) ||
            searchText.trim().length() < 2
        ) {
            return suggestions;
        }

        if (
            searchType != 'departure' &&
            searchType != 'arrival'
        ) {
            throw new AuraHandledException(
                'Invalid airport search type.'
            );
        }

        HttpRequest request = new HttpRequest();

        request.setEndpoint(
            NAMED_CREDENTIAL +
            '/api/v1/search?engine=google_flights_location_search' +
            '&q=' + encode(searchText.trim()) +
            '&search_type=' + encode(searchType) +
            '&hl=en'
        );

        request.setMethod('GET');
        request.setHeader('Accept', 'application/json');
        request.setTimeout(120000);

        Http http = new Http();
        HttpResponse response = http.send(request);

        if (response.getStatusCode() != 200) {

            System.debug(
                LoggingLevel.ERROR,
                'AIRPORT API ERROR: ' + response.getBody()
            );

            throw new AuraHandledException(
                'Airport search is currently unavailable. Please try again later.'
            );
        }

        Map<String, Object> payload =
            (Map<String, Object>) JSON.deserializeUntyped(
                response.getBody()
            );

        List<Object> locations =
            (List<Object>) payload.get('locations');

        if (locations == null) {
            return suggestions;
        }

        Set<String> addedCodes = new Set<String>();

        for (Object locationObject : locations) {

            Map<String, Object> locationData =
                (Map<String, Object>) locationObject;

            String locationName = getStringValue(
                locationData,
                'short_name'
            );

            if (String.isBlank(locationName)) {
                locationName = getStringValue(
                    locationData,
                    'full_name'
                );
            }

            String countryName = getStringValue(
                locationData,
                'country'
            );

            if (String.isBlank(countryName)) {
                countryName = getStringValue(
                    locationData,
                    'description'
                );
            }

            List<Object> airports =
                (List<Object>) locationData.get('airports');

            if (airports == null) {
                continue;
            }

            for (Object airportObject : airports) {

                Map<String, Object> airport =
                    (Map<String, Object>) airportObject;

                String airportCode = getStringValue(
                    airport,
                    'airport_code'
                );

                if (String.isBlank(airportCode)) {
                    continue;
                }

                airportCode = airportCode.toUpperCase();

                if (addedCodes.contains(airportCode)) {
                    continue;
                }

                String airportName = getStringValue(
                    airport,
                    'title'
                );

                if (String.isBlank(airportName)) {
                    airportName = getStringValue(
                        airport,
                        'name'
                    );
                }

                String cityName = getStringValue(
                    airport,
                    'city'
                );

                if (String.isBlank(cityName)) {
                    cityName = locationName;
                }

                AirportSuggestion item =
                    new AirportSuggestion();

                item.airportCode = airportCode;

                item.airportName =
                    String.isBlank(airportName)
                        ? cityName
                        : airportName;

                item.cityName = cityName;
                item.countryName = countryName;

                item.label =
                    item.airportName +
                    ' (' + item.airportCode + ')' +
                    (
                        String.isBlank(item.cityName)
                            ? ''
                            : ' — ' + item.cityName
                    );

                suggestions.add(item);
                addedCodes.add(airportCode);
            }
        }

        return suggestions;
    }


    // ==========================================
    // SAFE JSON STRING READER
    // ==========================================

    private static String getStringValue(
        Map<String, Object> source,
        String fieldName
    ) {

        if (
            source == null ||
            !source.containsKey(fieldName)
        ) {
            return null;
        }

        Object value = source.get(fieldName);

        return value == null
            ? null
            : String.valueOf(value);
    }


    // ==========================================
    // SAFE INTEGER READER
    // ==========================================

    private static Integer getIntegerValue(
        Object value
    ) {

        if (value == null) {
            return null;
        }

        try {
            return Integer.valueOf(String.valueOf(value));
        } catch (Exception e) {
            return null;
        }
    }


    // ==========================================
    // CITY TO AIRPORT CODE
    // ==========================================

    private static String resolveAirportCode(
        String location,
        String searchType
    ) {

        if (String.isBlank(location)) {
            throw new AuraHandledException(
                'Airport or city is required.'
            );
        }

        String searchValue = location.trim().toUpperCase();

        if (
            searchValue.length() == 3 &&
            Pattern.matches('^[A-Z]{3}$', searchValue)
        ) {
            return searchValue;
        }

        HttpRequest locationRequest = new HttpRequest();

        locationRequest.setEndpoint(
            NAMED_CREDENTIAL +
            '/api/v1/search?engine=google_flights_location_search' +
            '&q=' + encode(location) +
            '&search_type=' + encode(searchType) +
            '&hl=en'
        );

        locationRequest.setMethod('GET');
        locationRequest.setHeader('Accept', 'application/json');
        locationRequest.setTimeout(120000);

        Http http = new Http();
        HttpResponse response = http.send(locationRequest);

        if (response.getStatusCode() != 200) {
            throw new AuraHandledException(
                'Unable to find an airport for the selected location.'
            );
        }

        Map<String, Object> payload =
            (Map<String, Object>) JSON.deserializeUntyped(
                response.getBody()
            );

        List<Object> locations =
            (List<Object>) payload.get('locations');

        if (locations != null) {

            for (Object locationObject : locations) {

                Map<String, Object> locationData =
                    (Map<String, Object>) locationObject;

                List<Object> airports =
                    (List<Object>) locationData.get('airports');

                if (airports == null) {
                    continue;
                }

                for (Object airportObject : airports) {

                    Map<String, Object> airport =
                        (Map<String, Object>) airportObject;

                    String airportCode = getStringValue(
                        airport,
                        'airport_code'
                    );

                    if (!String.isBlank(airportCode)) {
                        return airportCode.toUpperCase();
                    }
                }
            }
        }

        throw new AuraHandledException(
            'No airport found for: ' + location
        );
    }


    // ==========================================
    // REQUEST VALIDATION
    // ==========================================

    private static void validateRequest(
        FlightSearchRequest request
    ) {

        if (
            request == null ||
            String.isBlank(request.departureId) ||
            String.isBlank(request.arrivalId) ||
            request.outboundDate == null
        ) {
            throw new AuraHandledException(
                'Departure, destination and departure date are required.'
            );
        }

        if (request.outboundDate < Date.today()) {
            throw new AuraHandledException(
                'Departure date cannot be in the past.'
            );
        }

        if (
            request.departureId.trim().equalsIgnoreCase(
                request.arrivalId.trim()
            )
        ) {
            throw new AuraHandledException(
                'Departure and destination must be different.'
            );
        }

        if (
            request.tripType == 'Round Trip' &&
            (
                request.returnDate == null ||
                request.returnDate <= request.outboundDate
            )
        ) {
            throw new AuraHandledException(
                'Return date must be after departure date.'
            );
        }

        if (request.infants == null) {
            request.infants = 0;
        }

        if (
            request.adults == null ||
            request.adults < 1 ||
            request.children == null ||
            request.children < 0 ||
            request.infants < 0 ||
            request.adults + request.children > 9
        ) {
            throw new AuraHandledException(
                'Passenger count is invalid. At least 1 adult is required and ' +
                'adults + children can be at most 9.'
            );
        }

        if (request.infants > request.adults) {
            throw new AuraHandledException(
                'Each infant must travel with an adult. ' +
                'Infants cannot outnumber adults.'
            );
        }

        if (
            request.tripType != 'One Way' &&
            request.tripType != 'Round Trip'
        ) {
            throw new AuraHandledException(
                'Invalid trip type.'
            );
        }
    }


    // ==========================================
    // URL ENCODING
    // ==========================================

    private static String encode(String value) {
        return EncodingUtil.urlEncode(value, 'UTF-8');
    }


    // ==========================================
    // CABIN CLASS
    // ==========================================

    private static String getTravelClass(
        String cabinClass
    ) {

        if (cabinClass == 'Premium Economy') {
            return 'premium_economy';
        }

        if (cabinClass == 'Business') {
            return 'business';
        }

        if (cabinClass == 'First') {
            return 'first_class';
        }

        return 'economy';
    }


    // ==========================================
    // IST TO SALESFORCE DATETIME
    // ==========================================

    private static Datetime convertISTToDatetime(
        String dateValue,
        String timeValue
    ) {

        if (
            String.isBlank(dateValue) ||
            String.isBlank(timeValue)
        ) {
            return null;
        }

        try {

            Date localDate = Date.valueOf(dateValue);

            List<String> timeParts = timeValue.split(':');

            if (timeParts.size() < 2) {
                return null;
            }

            Integer hourValue =
                Integer.valueOf(timeParts[0]);

            Integer minuteValue =
                Integer.valueOf(timeParts[1]);

            Integer secondValue = 0;

            if (timeParts.size() > 2) {
                secondValue =
                    Integer.valueOf(timeParts[2]);
            }

            if (
                hourValue < 0 || hourValue > 23 ||
                minuteValue < 0 || minuteValue > 59 ||
                secondValue < 0 || secondValue > 59
            ) {
                return null;
            }

            Datetime localAsUTC = Datetime.newInstanceGmt(
                localDate.year(),
                localDate.month(),
                localDate.day(),
                hourValue,
                minuteValue,
                secondValue
            );

            return localAsUTC.addMinutes(
                -IST_OFFSET_MINUTES
            );

        } catch (Exception e) {

            System.debug(
                LoggingLevel.ERROR,
                'IST DATE CONVERSION ERROR: ' + e.getMessage()
            );

            return null;
        }
    }
}
