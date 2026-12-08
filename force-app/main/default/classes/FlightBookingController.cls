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
        if (String.isBlank(tripType)) {
            tripType = 'One Way';
        }

        if (tripType != 'One Way' && tripType != 'Round Trip') {
            throw new AuraHandledException('Invalid trip type.');
        }

        if (departureDateTime == null ||
            departureDateTime <= System.now()) {
            throw new AuraHandledException(
                'This flight has already departed or has an invalid departure time.'
            );
        }

        if (arrivalDateTime == null ||
            arrivalDateTime <= departureDateTime) {
            throw new AuraHandledException('Invalid outbound arrival time.');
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

        if (price == null || price < 0 ||
            String.isBlank(currencyCode)) {
            throw new AuraHandledException(
                'A valid outbound flight price and currency are required.'
            );
        }

        if (passengers == null || passengers.isEmpty()) {
            throw new AuraHandledException(
                'Please add at least one passenger.'
            );
        }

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

            if (returnPrice == null || returnPrice < 0 ||
                String.isBlank(returnCurrencyCode)) {
                throw new AuraHandledException(
                    'A valid return flight price and currency are required.'
                );
            }
        }

        // Validate passengers and calculate chargeable passengers.
        Integer chargeablePassengers = 0;

        Set<String> validGenders =
            new Set<String>{'Male', 'Female', 'Other'};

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

            String dobText = passenger.get('dateOfBirth');

            if (String.isBlank(dobText)) {
                throw new AuraHandledException(
                    'Date of birth is required for every passenger.'
                );
            }

            Date dob;

            try {
                dob = Date.valueOf(dobText);
            } catch (Exception e) {
                throw new AuraHandledException(
                    'Invalid date of birth. Please enter a valid date.'
                );
            }

            if (dob > departureDateTime.date()) {
                throw new AuraHandledException(
                    'Date of birth cannot be after the travel date.'
                );
            }

            Integer age = calculateAge(
                dob,
                departureDateTime.date()
            );

            // Infants are stored as Child because the restricted
            // picklist contains Adult and Child, not Infant.
            if (age >= 2) {
                chargeablePassengers++;
            }

            // Validate any supplied passenger type, including the
            // older frontend value Infant. The saved type is derived
            // from DOB so that the picklist receives only valid values.
            String suppliedType = passenger.get('passengerType');

            if (!String.isBlank(suppliedType) &&
                suppliedType != 'Adult' &&
                suppliedType != 'Child' &&
                suppliedType != 'Infant') {
                throw new AuraHandledException(
                    'Passenger type must be Adult or Child.'
                );
            }
        }

        // ======================================
        // 2. CREATE BOOKING
        // ======================================

        Flight_Booking__c booking = new Flight_Booking__c(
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

            // Price and Return Price are stored as booking totals.
            // Infants under 2 are not included in either total.
            Price__c = price * chargeablePassengers,
            Currency_Code__c = currencyCode,
            Total_Passengers__c = passengers.size(),
            Booking_Status__c = 'Pending',
            Trip_Type__c = tripType
        );

        if (tripType == 'Round Trip') {
            booking.Return_Airline_Name__c = returnAirlineName;
            booking.Return_Flight_Number__c = returnFlightNumber;
            booking.Return_Departure_Airport__c =
                returnDepartureAirport;
            booking.Return_Arrival_Airport__c =
                returnArrivalAirport;
            booking.Return_Departure_Time__c =
                returnDepartureDateTime;
            booking.Return_Arrival_Time__c =
                returnArrivalDateTime;
            booking.Return_Duration__c = returnDuration;
            booking.Return_Stops__c = returnStops;
            booking.Return_Price__c =
                returnPrice * chargeablePassengers;
            booking.Return_Currency_Code__c = returnCurrencyCode;
        }

        insert booking;

        // ======================================
        // 3. CREATE PASSENGER RECORDS
        // ======================================

        List<Flight_Passenger__c> passengerRecords =
            new List<Flight_Passenger__c>();

        for (Map<String, String> passenger : passengers) {
            Date dob = Date.valueOf(passenger.get('dateOfBirth'));

            Integer age = calculateAge(
                dob,
                departureDateTime.date()
            );

            String savedPassengerType =
                age < 12 ? 'Child' : 'Adult';

            passengerRecords.add(
                new Flight_Passenger__c(
                    First_Name__c = passenger.get('firstName'),
                    Last_Name__c = passenger.get('lastName'),
                    Email__c = passenger.get('email'),
                    Phone__c = passenger.get('phone'),
                    Gender__c = passenger.get('gender'),
                    Date_of_Birth__c = dob,
                    Passenger_Status__c = 'Confirmed',
                    Passenger_Type__c = savedPassengerType,
                    Flight_Booking__c = booking.Id
                )
            );
        }

        insert passengerRecords;

      

        return booking.Id;
    }

    // ==========================================
    // 4. AGE CALCULATION
    // ==========================================

    private static Integer calculateAge(
        Date dob,
        Date travelDate
    ) {
        Integer age = travelDate.year() - dob.year();

        if (dob.addYears(age) > travelDate) {
            age--;
        }

        return age;
    }

    // ==========================================
    // 5. GET BOOKING DETAILS
    // ==========================================

    @AuraEnabled
    public static Map<String, Object> getBookingDetails(
        Id bookingId
    ) {
        if (bookingId == null) {
            throw new AuraHandledException('Booking ID is required.');
        }

        List<Flight_Booking__c> bookings = [
            SELECT Id, Name,
                Airline_Name__c, Flight_Number__c, Flight_ID__c,
                Departure_City__c, Destination_City__c,
                Departure_Airport__c, Arrival_Airport__c,
                Departure_Date_Time__c, Arrival_Date_Time__c,
                Booking_Status__c, Cabin_Class__c,
                Price__c, Currency_Code__c,
                Total_Passengers__c, Trip_Type__c,
                Return_Airline_Name__c, Return_Flight_Number__c,
                Return_Departure_Airport__c,
                Return_Arrival_Airport__c,
                Return_Departure_Time__c, Return_Arrival_Time__c,
                Return_Duration__c, Return_Stops__c,
                Return_Price__c, Return_Currency_Code__c,
                (SELECT Id, First_Name__c, Last_Name__c,
                    Passenger_Type__c, Passenger_Status__c,
                    Date_of_Birth__c
                 FROM Passengers__r
                 ORDER BY CreatedDate ASC)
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
            SELECT Id, First_Name__c, Last_Name__c,
                Email__c, Phone__c, Gender__c,
                Passenger_Type__c, Date_of_Birth__c,
                Passenger_Status__c
            FROM Flight_Passenger__c
            WHERE Flight_Booking__c = :bookingId
            ORDER BY CreatedDate ASC
        ];

        return new Map<String, Object>{
            'booking' => bookings[0],
            'passengers' => passengers
        };
    }

    // ==========================================
    // 6. GET CURRENT USER'S BOOKINGS
    // ==========================================

    @AuraEnabled(cacheable=true)
    public static List<Flight_Booking__c> getMyBookings() {
        return [
            SELECT Id, Name,
                Airline_Name__c, Flight_Number__c,
                Departure_City__c, Destination_City__c,
                Departure_Date_Time__c, Arrival_Date_Time__c,
                Booking_Status__c, Cabin_Class__c,
                Price__c, Currency_Code__c,
                Total_Passengers__c, Trip_Type__c,
                Return_Airline_Name__c, Return_Flight_Number__c,
                Return_Departure_Airport__c,
                Return_Arrival_Airport__c,
                Return_Departure_Time__c, Return_Arrival_Time__c,
                Return_Duration__c, Return_Stops__c,
                Return_Price__c, Return_Currency_Code__c,
                (SELECT Id, First_Name__c, Last_Name__c,
                    Passenger_Type__c, Passenger_Status__c,
                    Date_of_Birth__c
                 FROM Passengers__r
                 ORDER BY CreatedDate ASC)
            FROM Flight_Booking__c
            WHERE CreatedById = :UserInfo.getUserId()
            ORDER BY CreatedDate DESC
            LIMIT 100
        ];
    }

    // ==========================================
    // 7. CANCEL INDIVIDUAL PASSENGER
    // ==========================================

    @AuraEnabled
    public static void cancelPassenger(
        Id bookingId,
        Id passengerId
    ) {
        Flight_Booking__c booking = getOwnedBooking(bookingId);
        validateBeforeDeparture(booking);

        if (booking.Booking_Status__c == 'Cancelled') {
            throw new AuraHandledException(
                'This booking is already cancelled.'
            );
        }

        List<Flight_Passenger__c> passengerRecords = [
            SELECT Id, Date_of_Birth__c, Passenger_Type__c,
                Passenger_Status__c
            FROM Flight_Passenger__c
            WHERE Flight_Booking__c = :bookingId
            FOR UPDATE
        ];

        Flight_Passenger__c selectedPassenger;

        Integer oldChargeableCount = 0;
        Integer activeCount = 0;

        for (Flight_Passenger__c p : passengerRecords) {
            if (p.Passenger_Status__c != 'Cancelled') {
                activeCount++;

                if (isChargeable(p, booking.Departure_Date_Time__c)) {
                    oldChargeableCount++;
                }
            }

            if (p.Id == passengerId) {
                selectedPassenger = p;
            }
        }

        if (selectedPassenger == null) {
            throw new AuraHandledException(
                'Passenger was not found for this booking.'
            );
        }

        if (selectedPassenger.Passenger_Status__c == 'Cancelled') {
            throw new AuraHandledException(
                'This passenger is already cancelled.'
            );
        }

        // Recover the per-passenger fare before changing the count.
        Decimal outboundUnitFare = 0;
        Decimal returnUnitFare = 0;

        if (oldChargeableCount > 0) {
            outboundUnitFare =
                booking.Price__c / oldChargeableCount;

            if (booking.Trip_Type__c == 'Round Trip' &&
                booking.Return_Price__c != null) {
                returnUnitFare =
                    booking.Return_Price__c / oldChargeableCount;
            }
        }

        selectedPassenger.Passenger_Status__c = 'Cancelled';
        update selectedPassenger;

        Integer remainingPassengers = 0;
        Integer remainingChargeable = 0;

        for (Flight_Passenger__c p : passengerRecords) {
            if (p.Id == passengerId) {
                continue;
            }

            if (p.Passenger_Status__c != 'Cancelled') {
                remainingPassengers++;

                if (isChargeable(p, booking.Departure_Date_Time__c)) {
                    remainingChargeable++;
                }
            }
        }

        booking.Total_Passengers__c = remainingPassengers;

        booking.Price__c =
            outboundUnitFare * remainingChargeable;

        if (booking.Trip_Type__c == 'Round Trip') {
            booking.Return_Price__c =
                returnUnitFare * remainingChargeable;
        }

        booking.Booking_Status__c =
            remainingPassengers == 0 ? 'Cancelled' : 'Confirmed';

        update booking;
    }

    // ==========================================
    // 8. DETERMINE WHETHER PASSENGER IS CHARGEABLE
    // ==========================================

    private static Boolean isChargeable(
        Flight_Passenger__c passenger,
        Datetime departureDateTime
    ) {
        if (passenger.Date_of_Birth__c == null) {
            return passenger.Passenger_Type__c != 'Child';
        }

        Integer age = calculateAge(
            passenger.Date_of_Birth__c,
            departureDateTime.date()
        );

        return age >= 2;
    }

    // ==========================================
    // 9. CANCEL ENTIRE BOOKING
    // ==========================================

    @AuraEnabled
    public static void requestCancellation(Id bookingId) {
        Flight_Booking__c booking = getOwnedBooking(bookingId);
        validateBeforeDeparture(booking);

        if (booking.Booking_Status__c == 'Cancelled') {
            throw new AuraHandledException(
                'This booking is already cancelled.'
            );
        }

        List<Flight_Passenger__c> passengers = [
            SELECT Id, Passenger_Status__c
            FROM Flight_Passenger__c
            WHERE Flight_Booking__c = :bookingId
            FOR UPDATE
        ];

        for (Flight_Passenger__c p : passengers) {
            p.Passenger_Status__c = 'Cancelled';
        }

        if (!passengers.isEmpty()) {
            update passengers;
        }

        booking.Booking_Status__c = 'Cancelled';
        booking.Total_Passengers__c = 0;
        booking.Price__c = 0;

        if (booking.Trip_Type__c == 'Round Trip') {
            booking.Return_Price__c = 0;
        }

        update booking;
    }

    // ==========================================
    // 10. REQUEST BOOKING CHANGE
    // ==========================================

    @AuraEnabled
    public static void requestChange(Id bookingId) {
        Flight_Booking__c booking = getOwnedBooking(bookingId);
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
    // 11. GET BOOKING OWNED BY CURRENT USER
    // ==========================================

    private static Flight_Booking__c getOwnedBooking(Id bookingId) {
        if (bookingId == null) {
            throw new AuraHandledException('Booking ID is required.');
        }

        List<Flight_Booking__c> bookings = [
            SELECT Id, CreatedById, Departure_Date_Time__c,
                Booking_Status__c, Price__c, Return_Price__c,
                Trip_Type__c, Total_Passengers__c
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
    // 12. VALIDATE BEFORE DEPARTURE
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