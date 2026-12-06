
public with sharing class FlightBookingController {

    // ==========================================
    // 1. CREATE BOOKING
    // ==========================================

    @AuraEnabled
    public static Id createBooking(
        String airlineName,
        String flightNumber,
        String flightId,
        String departureCity,
        String destinationCity,
        String departureAirport,
        String arrivalAirport,
        Datetime departureDateTime,
        Datetime arrivalDateTime,
        String cabinClass,
        Decimal price,
        String currencyCode,
        List<Map<String, String>> passengers,

        // Round Trip Details
        String tripType,
        String returnAirlineName,
        String returnFlightNumber,
        String returnDepartureAirport,
        String returnArrivalAirport,
        Datetime returnDepartureDateTime,
        Datetime returnArrivalDateTime,
        String returnDuration,
        Decimal returnStops,
        Decimal returnPrice,
        String returnCurrencyCode
    ) {

        // ======================================
        // 1.1 Validate Trip Type
        // ======================================

        if (String.isBlank(tripType)) {
            tripType = 'One Way';
        }

        if (tripType != 'One Way' &&
            tripType != 'Round Trip') {

            throw new AuraHandledException(
                'Invalid trip type.'
            );
        }

        // ======================================
        // 1.2 Validate Outbound Flight
        // ======================================

        if (departureDateTime == null ||
            departureDateTime <= System.now()) {

            throw new AuraHandledException(
                'This flight has already departed or has an invalid departure time.'
            );
        }

        if (arrivalDateTime == null ||
            arrivalDateTime <= departureDateTime) {

            throw new AuraHandledException(
                'Invalid outbound arrival time.'
            );
        }

        if (String.isBlank(airlineName) ||
            String.isBlank(flightNumber) ||
            String.isBlank(departureCity) ||
            String.isBlank(destinationCity) ||
            String.isBlank(departureAirport) ||
            String.isBlank(arrivalAirport)) {

            throw new AuraHandledException(
                'Required outbound flight details are missing.'
            );
        }

        if (price == null || price < 0) {

            throw new AuraHandledException(
                'A valid outbound flight price is required.'
            );
        }

        if (String.isBlank(currencyCode)) {

            throw new AuraHandledException(
                'Outbound flight currency code is required.'
            );
        }

        // ======================================
        // 1.3 Validate Passengers
        // ======================================

        if (passengers == null ||
            passengers.isEmpty()) {

            throw new AuraHandledException(
                'Please add at least one passenger.'
            );
        }

        Set<String> validGenders =
            new Set<String>{ 'Male', 'Female', 'Other' };

        Set<String> validPassengerTypes =
            new Set<String>{ 'Adult', 'Child' };

        for (Map<String, String> passenger : passengers) {

            if (passenger == null) {

                throw new AuraHandledException(
                    'Invalid passenger details.'
                );
            }

            if (String.isBlank(passenger.get('firstName')) ||
                String.isBlank(passenger.get('lastName')) ||
                String.isBlank(passenger.get('email')) ||
                String.isBlank(passenger.get('phone'))) {

                throw new AuraHandledException(
                    'Please complete all passenger details.'
                );
            }

            String gender = passenger.get('gender');

            if (String.isBlank(gender) ||
                !validGenders.contains(gender)) {

                throw new AuraHandledException(
                    'Please select a valid gender for every passenger.'
                );
            }

            String passengerType =
                passenger.get('passengerType');

            if (String.isBlank(passengerType)) {
                passengerType = 'Adult';
            }

            if (!validPassengerTypes.contains(passengerType)) {

                throw new AuraHandledException(
                    'Passenger type must be Adult or Child.'
                );
            }
        }

        // ======================================
        // 1.4 Validate Return Flight
        // ======================================

        if (tripType == 'Round Trip') {

            if (String.isBlank(returnAirlineName) ||
                String.isBlank(returnFlightNumber) ||
                String.isBlank(returnDepartureAirport) ||
                String.isBlank(returnArrivalAirport) ||
                returnDepartureDateTime == null ||
                returnArrivalDateTime == null) {

                throw new AuraHandledException(
                    'Complete return flight details are required for a round trip.'
                );
            }

            if (returnDepartureDateTime <= arrivalDateTime ||
                returnArrivalDateTime <= returnDepartureDateTime) {

                throw new AuraHandledException(
                    'Invalid return flight dates or times.'
                );
            }

            if (returnPrice == null || returnPrice < 0) {

                throw new AuraHandledException(
                    'A valid return flight price is required.'
                );
            }

            if (String.isBlank(returnCurrencyCode)) {

                throw new AuraHandledException(
                    'Return flight currency code is required.'
                );
            }
        }

        // ======================================
        // 2. Create Booking Record
        // ======================================

        Flight_Booking__c booking =
            new Flight_Booking__c(

                Airline_Name__c = airlineName,
                Flight_Number__c = flightNumber,
                Flight_ID__c = flightId,

                Departure_City__c = departureCity,
                Destination_City__c = destinationCity,

                Departure_Airport__c = departureAirport,
                Arrival_Airport__c = arrivalAirport,

                Departure_Date_Time__c = departureDateTime,
                Arrival_Date_Time__c = arrivalDateTime,

                Booking_Date__c = Date.today(),

                Cabin_Class__c = cabinClass,

                Price__c = price,
                Currency_Code__c = currencyCode,

                Total_Passengers__c = passengers.size(),

                Booking_Status__c = 'Pending',
                Trip_Type__c = tripType
            );

        // ======================================
        // 2.1 Save Return Details
        // ======================================

        if (tripType == 'Round Trip') {

            booking.Return_Airline_Name__c =
                returnAirlineName;

            booking.Return_Flight_Number__c =
                returnFlightNumber;

            booking.Return_Departure_Airport__c =
                returnDepartureAirport;

            booking.Return_Arrival_Airport__c =
                returnArrivalAirport;

            booking.Return_Departure_Time__c =
                returnDepartureDateTime;

            booking.Return_Arrival_Time__c =
                returnArrivalDateTime;

            booking.Return_Duration__c =
                returnDuration;

            booking.Return_Stops__c =
                returnStops;

            booking.Return_Price__c =
                returnPrice;

            booking.Return_Currency_Code__c =
                returnCurrencyCode;
        }

        insert booking;

        // ======================================
        // 3. Create Passenger Records
        // ======================================

        List<Flight_Passenger__c> passengerRecords =
            new List<Flight_Passenger__c>();

          
for (Map<String, String> passenger : passengers) {

    System.debug(LoggingLevel.ERROR,
        'PASSENGER INPUT MAP = ' + JSON.serialize(passenger));

    String passengerType =
        passenger.get('passengerType');

    if (String.isBlank(passengerType)) {
        passengerType = 'Adult';
    }

    Flight_Passenger__c passengerRecord =
        new Flight_Passenger__c(

            First_Name__c = passenger.get('firstName'),
            Last_Name__c = passenger.get('lastName'),
            Email__c = passenger.get('email'),
            Phone__c = passenger.get('phone'),
            Gender__c = passenger.get('gender'),
            Passenger_Type__c = passengerType,
            Flight_Booking__c = booking.Id
        );

    System.debug(LoggingLevel.ERROR,
        'PASSENGER RECORD GENDER = ' + passengerRecord.Gender__c);

    System.debug(LoggingLevel.ERROR,
        'PASSENGER RECORD TYPE = ' + passengerRecord.Passenger_Type__c);

    passengerRecords.add(passengerRecord);
}
insert passengerRecords;

// Confirm booking after all passenger records are saved
update new Flight_Booking__c(
    Id = booking.Id,
    Booking_Status__c = 'Confirmed'
);

return booking.Id;
    }


    // ==========================================
    // 4. GET BOOKING DETAILS AND PASSENGERS
    // ==========================================

    @AuraEnabled
    public static Map<String, Object> getBookingDetails(
        Id bookingId
    ) {

        if (bookingId == null) {

            throw new AuraHandledException(
                'Booking ID is required.'
            );
        }

        List<Flight_Booking__c> bookings = [

            SELECT
                Id,
                Name,

                Airline_Name__c,
                Flight_Number__c,
                Flight_ID__c,

                Departure_City__c,
                Destination_City__c,

                Departure_Airport__c,
                Arrival_Airport__c,

                Departure_Date_Time__c,
                Arrival_Date_Time__c,

                Booking_Status__c,
                Cabin_Class__c,

                Price__c,
                Currency_Code__c,

                Total_Passengers__c,
                Trip_Type__c,

                Return_Airline_Name__c,
                Return_Flight_Number__c,

                Return_Departure_Airport__c,
                Return_Arrival_Airport__c,

                Return_Departure_Time__c,
                Return_Arrival_Time__c,

                Return_Duration__c,
                Return_Stops__c,

                Return_Price__c,
                Return_Currency_Code__c

            FROM Flight_Booking__c

            WHERE Id = :bookingId
            AND CreatedById = :UserInfo.getUserId()

            LIMIT 1
        ];

        if (bookings.isEmpty()) {

            throw new AuraHandledException(
                'Booking not found or you do not have access to it.'
            );
        }

        List<Flight_Passenger__c> passengers = [

            SELECT
                Id,

                First_Name__c,
                Last_Name__c,

                Email__c,
                Phone__c,

                Gender__c,
                Passenger_Type__c

            FROM Flight_Passenger__c

            WHERE Flight_Booking__c = :bookingId

            ORDER BY CreatedDate ASC
        ];

        Map<String, Object> result =
            new Map<String, Object>();

        result.put('booking', bookings[0]);
        result.put('passengers', passengers);

        return result;
    }


    // ==========================================
    // 5. GET CURRENT USER'S BOOKINGS
    // ==========================================

    @AuraEnabled
    public static List<Flight_Booking__c> getMyBookings() {

        return [

            SELECT
                Id,
                Name,

                Airline_Name__c,
                Flight_Number__c,

                Departure_City__c,
                Destination_City__c,

                Departure_Date_Time__c,
                Arrival_Date_Time__c,

                Booking_Status__c,
                Cabin_Class__c,

                Price__c,
                Currency_Code__c,

                Total_Passengers__c,
                Trip_Type__c,

                Return_Airline_Name__c,
                Return_Flight_Number__c,

                Return_Departure_Airport__c,
                Return_Arrival_Airport__c,

                Return_Departure_Time__c,
                Return_Arrival_Time__c,

                Return_Duration__c,
                Return_Stops__c,

                Return_Price__c,
                Return_Currency_Code__c

            FROM Flight_Booking__c

            WHERE CreatedById = :UserInfo.getUserId()

            ORDER BY CreatedDate DESC

            LIMIT 100
        ];
    }


    // ==========================================
    // 6. CANCEL BOOKING
    // ==========================================

    @AuraEnabled
    public static void requestCancellation(
        Id bookingId
    ) {

        Flight_Booking__c booking =
            getOwnedBooking(bookingId);

        validateBeforeDeparture(booking);

        if (booking.Booking_Status__c == 'Cancelled') {

            throw new AuraHandledException(
                'This booking is already cancelled.'
            );
        }

        booking.Booking_Status__c = 'Cancelled';

        update booking;
    }


    // ==========================================
    // 7. REQUEST BOOKING CHANGE
    // ==========================================

    @AuraEnabled
    public static void requestChange(
        Id bookingId
    ) {

        Flight_Booking__c booking =
            getOwnedBooking(bookingId);

        validateBeforeDeparture(booking);

        if (booking.Booking_Status__c == 'Cancelled') {

            throw new AuraHandledException(
                'A cancelled booking cannot be changed.'
            );
        }

        throw new AuraHandledException(
            'The flight change request can be recorded after the change details are provided.'
        );
    }


    // ==========================================
    // 8. GET BOOKING OWNED BY CURRENT USER
    // ==========================================

    private static Flight_Booking__c getOwnedBooking(
        Id bookingId
    ) {

        if (bookingId == null) {

            throw new AuraHandledException(
                'Booking ID is required.'
            );
        }

        List<Flight_Booking__c> bookings = [

            SELECT
                Id,
                CreatedById,
                Departure_Date_Time__c,
                Booking_Status__c

            FROM Flight_Booking__c

            WHERE Id = :bookingId
            AND CreatedById = :UserInfo.getUserId()

            LIMIT 1

            FOR UPDATE
        ];

        if (bookings.isEmpty()) {

            throw new AuraHandledException(
                'Booking not found or you do not have access to it.'
            );
        }

        return bookings[0];
    }


    // ==========================================
    // 9. VALIDATE BEFORE DEPARTURE
    // ==========================================

    private static void validateBeforeDeparture(
        Flight_Booking__c booking
    ) {

        if (booking.Departure_Date_Time__c == null ||
            booking.Departure_Date_Time__c <= System.now()) {

            throw new AuraHandledException(
                'Changes and cancellations are not allowed after scheduled departure.'
            );
        }
    }
}
