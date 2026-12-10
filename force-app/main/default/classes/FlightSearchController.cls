
public with sharing class FlightSearchController {

    // SEARCH OUTBOUND FLIGHTS

    @AuraEnabled
    public static List<FlightSearchResponse> searchFlights(
        FlightSearchRequest request
    ) {
        try {
            return FlightSearchService.searchFlights(request);
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    // SEARCH RETURN FLIGHTS

    @AuraEnabled
    public static List<FlightSearchResponse> searchReturnFlights(
        FlightSearchRequest request
    ) {
        try {
            return FlightSearchService.searchReturnFlights(request);
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    // AIRPORT AUTOCOMPLETE

    @AuraEnabled
    public static List<AirportSuggestion> searchAirportSuggestions(
        String searchText,
        String searchType
    ) {
        try {
            return FlightSearchService.searchAirportSuggestions(
                searchText,
                searchType
            );
        } catch (Exception e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    // SAVE SEARCH HISTORY

    @AuraEnabled
    public static void saveSearchHistory(
        String departureId,
        String arrivalId,
        Date outboundDate,
        Date returnDate,
        String tripType,
        Integer adults,
        Integer children,
        Integer infants,
        String cabinClass,
        String currencyCode,
        String departureAirport,
        String arrivalAirport,
        String departureCity,
        String destinationCity
    ) {
        try {

            Flight_Search_History__c history =
                new Flight_Search_History__c();

            history.Departure_Airport__c =
                String.isBlank(departureAirport) ? departureId : departureAirport;
            history.Arrival_Airport__c =
                String.isBlank(arrivalAirport) ? arrivalId : arrivalAirport;

            history.Departure_City__c =
                String.isBlank(departureCity) ? departureId : departureCity;
            history.Destination_City__c =
                String.isBlank(destinationCity) ? arrivalId : destinationCity;

            history.Departure_Date__c = outboundDate;
            history.Return_Date__c = returnDate;
            history.Search_Date__c = System.now();

            history.Trip_Type__c = tripType;
            history.Adults__c = adults;
            history.Children__c = children;
            history.Infants__c = infants == null ? 0 : infants;
            history.Cabin_Class__c = cabinClass;
            history.Currency_Code__c = currencyCode;

            insert history;

        } catch (Exception e) {

            throw new AuraHandledException(
                'Unable to save search history: ' + e.getMessage()
            );
        }
    }
}
