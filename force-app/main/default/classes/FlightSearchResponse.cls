
public class FlightSearchResponse {

    // OUTBOUND FLIGHT DETAILS

    @AuraEnabled public String id;

    @AuraEnabled public String airlineName;
    @AuraEnabled public String airlineLogo;
    @AuraEnabled public String flightNumber;

    @AuraEnabled public String departureAirport;
    @AuraEnabled public String arrivalAirport;

    @AuraEnabled public String departureTime;
    @AuraEnabled public String arrivalTime;

    @AuraEnabled public String departureDateTime;
    @AuraEnabled public String arrivalDateTime;

    @AuraEnabled public Datetime departureInstant;
    @AuraEnabled public Datetime arrivalInstant;

    @AuraEnabled public String duration;
    @AuraEnabled public Integer stops;

    // RETURN FLIGHT DETAILS

    @AuraEnabled public String returnAirlineName;
    @AuraEnabled public String returnAirlineLogo;
    @AuraEnabled public String returnFlightNumber;

    @AuraEnabled public String returnDepartureAirport;
    @AuraEnabled public String returnArrivalAirport;

    @AuraEnabled public String returnDepartureTime;
    @AuraEnabled public String returnArrivalTime;

    @AuraEnabled public String returnDepartureDateTime;
    @AuraEnabled public String returnArrivalDateTime;

    @AuraEnabled public Datetime returnDepartureInstant;
    @AuraEnabled public Datetime returnArrivalInstant;

    @AuraEnabled public String returnDuration;
    @AuraEnabled public Integer returnStops;

    // BOOKING DETAILS

    @AuraEnabled public Decimal price;
    @AuraEnabled public Decimal returnPrice;

    @AuraEnabled public String currencyCode;
    @AuraEnabled public String tripType;

    @AuraEnabled public String bookingLink;
}
