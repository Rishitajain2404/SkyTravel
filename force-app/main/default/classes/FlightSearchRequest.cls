
public class FlightSearchRequest {

    @AuraEnabled
    public String departureId { get; set; }

    @AuraEnabled
    public String arrivalId { get; set; }

    @AuraEnabled
    public Date outboundDate { get; set; }

    @AuraEnabled
    public Date returnDate { get; set; }

    @AuraEnabled
    public String tripType { get; set; }

    @AuraEnabled
    public Integer adults { get; set; }

    @AuraEnabled
    public Integer children { get; set; }

    @AuraEnabled
    public Integer infants { get; set; }

    @AuraEnabled
    public String cabinClass { get; set; }

    @AuraEnabled
    public String currencyCode { get; set; }

    public FlightSearchRequest() {
        adults = 1;
        children = 0;
        infants = 0;
        tripType = 'One Way';
        cabinClass = 'Economy';
        currencyCode = 'INR';
    }
}
