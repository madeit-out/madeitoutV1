import usePageTitle from "../hooks/usePageTitle";
import SignUp from "../components/Signup";
import AuthLayout from "../components/AuthLayout";

export default function SignupPage() {
  usePageTitle("Create account");
  return (
    <AuthLayout>
      <SignUp />
    </AuthLayout>
  );
}
