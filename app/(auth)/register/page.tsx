import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RegisterForm } from "@/components/auth/register-form";

export default function RegisterPage() {
  return (
    <Card className="border-0 bg-card/90 shadow-sm ring-1 ring-foreground/8 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="font-heading text-2xl">
          Create your organization
        </CardTitle>
        <CardDescription>
          Register as Chief Accountant and set up your first tenant.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <RegisterForm />
      </CardContent>
    </Card>
  );
}
