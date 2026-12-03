import { Button } from "@/components/ui/button";

export function SignOutButton() {
  return (
    <form action="/forms/sign-out" method="post">
      <Button type="submit" variant="outline" size="sm">
        Đăng xuất
      </Button>
    </form>
  );
}
