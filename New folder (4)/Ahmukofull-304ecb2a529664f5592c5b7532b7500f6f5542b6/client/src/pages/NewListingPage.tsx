import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import ListingForm from "../components/listings/ListingForm";

const NewListingPage = () => {
  return (
    <div className="max-w-2xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle>Create New Listing</CardTitle>
          <CardDescription>Post your item for sale on Ahmuko marketplace</CardDescription>
        </CardHeader>
        <CardContent>
          <ListingForm />
        </CardContent>
      </Card>
    </div>
  );
};

export default NewListingPage;
